import json
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.prompts import ChatPromptTemplate
from ...schemas import AgentState, ReviewFinding
from .prompts import SECURITY_SYSTEM_PROMPT
from ....infrastructure.llm.client import get_llm

def run_security_agent(state: AgentState) -> dict:
    """
    This is the LangGraph Node for the Security Agent.
    It reads the state, calls the LLM, and returns the updated state.
    """
    print(f"--> [Security Agent] Starting review for Job {state.job_id}")


    llm = get_llm()

    structured_llm = llm.with_structured_output(list[ReviewFinding])

    prompt = ChatPromptTemplate.from_messages([
        ("system", SECURITY_SYSTEM_PROMPT),
        ("human", "Please analyze the code and provide the security findings.")
    ])

    # 4. Create the LangChain pipeline (Prompt -> LLM)
    chain = prompt | structured_llm

    # 5. Extract the data from the state to inject into the prompt
    # We must convert the Pydantic models back to JSON strings for the prompt
    semgrep_json_string = json.dumps(state.tool_results.model_dump(), indent=2)
    git_diff_string = state.context_bundle.git_diff

    # 6. Execute the LLM
    print("--> [Security Agent] Calling LLM...")
    response_findings = chain.invoke({
        "git_diff": git_diff_string,
        "semgrep_json": semgrep_json_string
    })

    # 7. Convert the Pydantic objects back to dictionaries to store in the State
    drafts = [finding.model_dump() for finding in response_findings]
    
    print(f"--> [Security Agent] Finished! Found {len(drafts)} issues.")

    # 8. Return the partial state update (LangGraph will automatically append this to the main state)
    return {"security_drafts": drafts}
