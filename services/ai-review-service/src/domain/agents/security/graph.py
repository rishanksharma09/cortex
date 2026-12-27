import json
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.prompts import ChatPromptTemplate
from ...schemas import AgentState, ReviewFinding
from ..base import format_memory_context
from .prompts import SECURITY_SYSTEM_PROMPT
from ....infrastructure.llm.client import get_llm

def run_security_agent(state: AgentState) -> dict:
    """
    This is the LangGraph Node for the Security Agent.
    It reads the state, calls the LLM, and returns the updated state.
    """
    print(f"--> [Security Agent] Starting review for Job {state.job_id}")


    llm = get_llm()

    from pydantic import RootModel
    structured_llm = llm.with_structured_output(RootModel[list[ReviewFinding]])

    prompt = ChatPromptTemplate.from_messages([
        ("system", SECURITY_SYSTEM_PROMPT),
        ("human", "Please analyze the code and provide the security findings.")
    ])

    chain = prompt | structured_llm


    semgrep_json_string = json.dumps(state.tool_results.model_dump(), indent=2)
    git_diff_string = state.context_bundle.git_diff
    memory_context_string = format_memory_context(state.context_bundle.memory_bundle)

    print("--> [Security Agent] Calling LLM...")
    response_findings = chain.invoke({
        "git_diff": git_diff_string,
        "semgrep_json": semgrep_json_string,
        "memory_context": memory_context_string
    })

    drafts = [finding.model_dump() for finding in response_findings.root]
    
    print(f"--> [Security Agent] Finished! Found {len(drafts)} issues.")

    return {"security_drafts": drafts}
