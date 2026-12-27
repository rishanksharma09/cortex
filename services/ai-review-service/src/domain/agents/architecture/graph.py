from langchain_core.prompts import ChatPromptTemplate
from ...schemas import AgentState, ReviewFinding
from ..base import format_memory_context
from .prompts import ARCHITECTURE_SYSTEM_PROMPT
from ....infrastructure.llm.client import get_llm

def run_architecture_agent(state: AgentState) -> dict:
    """
    This is the LangGraph Node for the Architecture Agent.
    It reads the state, calls the LLM, and returns the updated state.
    """
    print(f"--> [Architecture Agent] Starting review for Job {state.job_id}")

    llm = get_llm()

    from pydantic import RootModel
    structured_llm = llm.with_structured_output(RootModel[list[ReviewFinding]])

    prompt = ChatPromptTemplate.from_messages([
        ("system", ARCHITECTURE_SYSTEM_PROMPT),
        ("human", "Please analyze the architectural structure of the code changes and provide findings.")
    ])

    chain = prompt | structured_llm

    git_diff_string = state.context_bundle.git_diff
    changed_files_string = ", ".join(state.context_bundle.files)
    memory_context_string = format_memory_context(state.context_bundle.memory_bundle)

    print("--> [Architecture Agent] Calling LLM...")
    response_findings = chain.invoke({
        "git_diff": git_diff_string,
        "changed_files": changed_files_string,
        "memory_context": memory_context_string
    })

    drafts = [finding.model_dump() for finding in response_findings.root]
    
    print(f"--> [Architecture Agent] Finished! Found {len(drafts)} issues.")

    return {"architecture_drafts": drafts}
