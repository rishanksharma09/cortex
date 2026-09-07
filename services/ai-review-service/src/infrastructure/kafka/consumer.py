import json
import logging
import asyncio
import time
from aiokafka import AIOKafkaConsumer
from src.core.config import settings
from src.infrastructure.redis.redis_client import (
    get_context_bundle, 
    get_tool_results, 
    save_review_results
)
from src.domain.orchestrator import run_review_workflow
from src.infrastructure.database.session import async_session_factory
from src.infrastructure.database.repository import (
    create_review_report,
    add_review_findings,
    add_agent_executions,
    create_human_feedback
)
from src.infrastructure.kafka.publisher import publish_review_completed

logger = logging.getLogger("ai-review-service")

# Global consumer states
_consumer = None
_running = False

async def start_kafka_consumer():
    """Starts the Kafka consumer background loop."""
    global _consumer, _running
    if _running:
        logger.warning("Kafka consumer is already running")
        return

    logger.info(f"Starting Kafka consumer on brokers: {settings.KAFKA_BROKERS}...")
    _consumer = AIOKafkaConsumer(
        "engineering.tools.completed",
        "engineering.feedback.received",
        bootstrap_servers=settings.KAFKA_BROKERS,
        group_id="ai-review-service-group",
        value_deserializer=lambda m: json.loads(m.decode("utf-8")),
        auto_offset_reset="earliest"
    )

    try:
        await _consumer.start()
        _running = True
        logger.info("Kafka consumer started successfully. Listening for events...")
        
        async for msg in _consumer:
            if not _running:
                break
            
            logger.info(f"Consumed Kafka message from topic: {msg.topic}")
            try:
                if msg.topic == "engineering.tools.completed":
                    await handle_tools_completed(msg.value)
                elif msg.topic == "engineering.feedback.received":
                    await handle_feedback_received(msg.value)
            except Exception as e:
                logger.error(f"Error processing Kafka message on {msg.topic}: {e}", exc_info=True)
                
    except asyncio.CancelledError:
        logger.info("Kafka consumer loop cancelled")
    except Exception as e:
        logger.critical(f"Kafka consumer error: {e}", exc_info=True)
    finally:
        await stop_kafka_consumer()

async def stop_kafka_consumer():
    """Stops the Kafka consumer gracefully."""
    global _consumer, _running
    _running = False
    if _consumer is not None:
        logger.info("Stopping Kafka consumer...")
        try:
            await _consumer.stop()
        except Exception as e:
            logger.error(f"Error stopping Kafka consumer: {e}")
        _consumer = None
        logger.info("Kafka consumer stopped")

async def handle_tools_completed(payload: dict):
    """
    Handles 'engineering.tools.completed' event.
    """
    job_id = payload.get("jobId")
    repo_id = payload.get("repoId")
    pr_number = payload.get("prNumber")
    
    if not job_id:
        logger.error("Received tools completed event without jobId")
        return

    logger.info(f"Processing review for Job ID: {job_id}")

    # 1. Fetch context and tool results from Redis
    context_bundle = await get_context_bundle(job_id)
    tool_results = await get_tool_results(job_id)

    if not context_bundle:
        logger.warning(f"Context bundle not found in Redis for job {job_id}. Aborting review.")
        return

    # 2. Run the review workflow & measure overall latency
    start_time = time.perf_counter()
    state = await run_review_workflow(job_id, context_bundle, tool_results)
    overall_latency_ms = int((time.perf_counter() - start_time) * 1000)

    final_review = state.final_review
    if not final_review:
        logger.warning(f"No final review generated for job {job_id}")
        return

    # 3. Save full review results to Redis for high availability
    try:
        await save_review_results(job_id, final_review.model_dump())
    except Exception as e:
        logger.warning(f"Failed to cache review results to Redis for job {job_id}: {e}")

    # 4. Save results to PostgreSQL (if configured)
    if async_session_factory is not None:
        try:
            async with async_session_factory() as session:
                try:
                    # A. Create Review Report
                    report = await create_review_report(
                        db=session,
                        review_job_id=job_id,
                        risk_score=final_review.risk_score,
                        summary=final_review.summary
                    )

                    # B. Save Findings
                    findings_data = []
                    for f in final_review.findings:
                        agent_type = "SECURITY"
                        rec_lower = f.recommendation.lower()
                        if any(k in rec_lower for k in ["test", "coverage", "mock", "assert"]):
                            agent_type = "TESTING"
                        elif any(k in rec_lower for k in ["architecture", "layer", "dependency", "structure", "module"]):
                            agent_type = "ARCHITECTURE"
                        
                        findings_data.append({
                            "agent_type": agent_type,
                            "severity": f.severity,
                            "confidence": f.confidence,
                            "file": f.file,
                            "line": f.line,
                            "recommendation": f.recommendation,
                            "evidence": [ev.model_dump() for ev in f.evidence]
                        })
                    
                    await add_review_findings(session, report.id, findings_data)

                    # C. Save Agent Telemetry Executions
                    executions_data = []
                    agents_that_ran = []
                    if state.security_drafts:
                        agents_that_ran.append("SECURITY")
                    if state.architecture_drafts:
                        agents_that_ran.append("ARCHITECTURE")
                    if state.testing_drafts:
                        agents_that_ran.append("TESTING")
                    
                    agents_that_ran.append("CONSENSUS")

                    node_latency = overall_latency_ms // len(agents_that_ran) if agents_that_ran else overall_latency_ms

                    for agent in agents_that_ran:
                        executions_data.append({
                            "agent_type": agent,
                            "model": "gemini-2.5-flash",
                            "provider": "google",
                            "tokens_input": 0,
                            "tokens_output": 0,
                            "latency_ms": node_latency,
                            "status": "SUCCESS"
                        })
                    
                    await add_agent_executions(session, report.id, executions_data)

                    await session.commit()
                    logger.info(f"Review results and executions successfully saved to database for job {job_id}")
                except Exception as db_err:
                    logger.error(f"Database transaction error saving review for job {job_id}: {db_err}", exc_info=True)
                    await session.rollback()
        except Exception as conn_err:
            logger.warning(f"Database connection error for job {job_id}: {conn_err}. Continuing to publish review completed event.")

    # 5. Emit 'engineering.review.completed' Kafka event
    findings_count = len(final_review.findings)
    await publish_review_completed(
        job_id=job_id,
        repo_id=repo_id,
        pr_number=pr_number,
        risk_score=final_review.risk_score,
        findings_count=findings_count
    )

async def handle_feedback_received(payload: dict):
    """
    Handles 'engineering.feedback.received' event.
    """
    finding_id = payload.get("findingId")
    user_id = payload.get("userId")
    action = payload.get("action")
    comment = payload.get("comment")

    if not finding_id or not user_id or not action:
        logger.warning(f"Received feedback event with missing fields: {payload}")
        return

    if async_session_factory is not None:
        async with async_session_factory() as session:
            try:
                await create_human_feedback(
                    db=session,
                    finding_id=finding_id,
                    user_id=user_id,
                    action=action,
                    comment=comment
                )
                await session.commit()
                logger.info(f"Feedback action {action} logged successfully for finding {finding_id}")
            except Exception as db_err:
                logger.error(f"Database error logging feedback for finding {finding_id}: {db_err}", exc_info=True)
                await session.rollback()
                raise
    else:
        logger.warning(f"Database not configured; skipping persisting feedback for finding {finding_id}")
