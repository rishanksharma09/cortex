from enum import Enum
from langgraph.graph import StateGraph, START, END
from .schemas import AgentState, ContextBundle, ToolResults, FinalReview
from .router import PRTriageRouter, AgentType
from .agents.security.graph import run_security_agent
from .agents.architecture.graph import run_architecture_agent
from .agents.testing.graph import run_testing_agent
from .agents.consensus.graph import run_consensus_agent

class NodeName(str, Enum):
    SECURITY = "security"
    ARCHITECTURE = "architecture"
    TESTING = "testing"
    CONSENSUS = "consensus"
    SKIP_REVIEW = "skip_review"

def route_pr(state: AgentState) -> list[str]:
    """
    Conditional routing function for LangGraph.
    Uses PRTriageRouter to decide which agents to run in parallel.
    """
    router = PRTriageRouter()
    agents = router.route(state.context_bundle.files)
    
    nodes = []
    for agent in agents:
        if agent == AgentType.SECURITY:
            nodes.append(NodeName.SECURITY)
        elif agent == AgentType.ARCHITECTURE:
            nodes.append(NodeName.ARCHITECTURE)
        elif agent == AgentType.TESTING:
            nodes.append(NodeName.TESTING)
            
    if not nodes:
        return [NodeName.SKIP_REVIEW]
        
    return nodes

def skip_review_node(state: AgentState) -> dict:
    """
    Fallback node for PRs that don't need any automated reviews (e.g., markdown changes).
    """
    return {
        "final_review": FinalReview(
            summary="No review generated because the PR contains only documentation or assets.",
            risk_score=0,
            findings=[]
        )
    }


workflow = StateGraph(AgentState)

workflow.add_node(NodeName.SECURITY, run_security_agent)
workflow.add_node(NodeName.ARCHITECTURE, run_architecture_agent)
workflow.add_node(NodeName.TESTING, run_testing_agent)
workflow.add_node(NodeName.CONSENSUS, run_consensus_agent)
workflow.add_node(NodeName.SKIP_REVIEW, skip_review_node)

workflow.add_conditional_edges(
    START,
    route_pr,
    {
        NodeName.SECURITY: NodeName.SECURITY,
        NodeName.ARCHITECTURE: NodeName.ARCHITECTURE,
        NodeName.TESTING: NodeName.TESTING,
        NodeName.SKIP_REVIEW: NodeName.SKIP_REVIEW
    }
)

workflow.add_edge(NodeName.SECURITY, NodeName.CONSENSUS)
workflow.add_edge(NodeName.ARCHITECTURE, NodeName.CONSENSUS)
workflow.add_edge(NodeName.TESTING, NodeName.CONSENSUS)

workflow.add_edge(NodeName.CONSENSUS, END)
workflow.add_edge(NodeName.SKIP_REVIEW, END)

orchestrator_graph = workflow.compile()


async def run_review_workflow(
    job_id: str,
    context_bundle: ContextBundle,
    tool_results: ToolResults
) -> FinalReview:
    """
    Executes the multi-agent code review workflow end-to-end.
    """
    initial_state = AgentState(
        job_id=job_id,
        context_bundle=context_bundle,
        tool_results=tool_results,
        security_drafts=[],
        architecture_drafts=[],
        testing_drafts=[],
        final_review=None
    )
    
    final_state_dict = await orchestrator_graph.ainvoke(initial_state)
    
    if isinstance(final_state_dict, dict):
        final_review = final_state_dict.get("final_review")
    else:
        final_review = final_state_dict.final_review
        
    return final_review
