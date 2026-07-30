import json
from langchain_core.prompts import ChatPromptTemplate
from ...schemas import AgentState, FinalReview
from .prompts import CONSENSUS_SYSTEM_PROMPT
from ....infrastructure.llm.client import get_llm

def run_consensus_agent(state: AgentState) -> dict:
    """
    This is the LangGraph Node for the Consensus Agent.
    It reads all drafts from the state, runs the LLM to deduplicate & consolidate them,
    and returns the final review.
    """
    print(f"--> [Consensus Agent] Starting consolidation for Job {state.job_id}")

    llm = get_llm()

    structured_llm = llm.with_structured_output(FinalReview)

    prompt = ChatPromptTemplate.from_messages([
        ("system", CONSENSUS_SYSTEM_PROMPT),
        ("human", "Please merge the drafts and produce the final review report.")
    ])

    chain = prompt | structured_llm

    security_drafts_string = json.dumps(state.security_drafts, indent=2)
    architecture_drafts_string = json.dumps(state.architecture_drafts, indent=2)
    testing_drafts_string = json.dumps(state.testing_drafts, indent=2)
    git_diff_string = state.context_bundle.git_diff

    print("--> [Consensus Agent] Calling LLM...")
    response_final_review = chain.invoke({
        "security_drafts": security_drafts_string,
        "architecture_drafts": architecture_drafts_string,
        "testing_drafts": testing_drafts_string,
        "git_diff": git_diff_string
    })

    print(f"--> [Consensus Agent] Finished! Risk Score: {response_final_review.risk_score}, Findings Count: {len(response_final_review.findings)}")

    return {"final_review": response_final_review}
