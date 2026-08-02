from enum import Enum

class AgentType(str, Enum):
    SECURITY = "SECURITY"
    ARCHITECTURE = "ARCHITECTURE"
    TESTING = "TESTING"
    CONSENSUS = "CONSENSUS"

class PRTriageRouter:
    """
    Deterministic router to determine which specialized AI agents need to run
    based on the files changed in a Pull Request.
    """
    def route(self, changed_files: list[str]) -> list[AgentType]:
        agents = []

        non_doc_files = [
            f for f in changed_files
            if not f.lower().endswith(('.md', '.txt', '.rst', '.png', '.jpg', '.jpeg', '.gif', '.svg'))
        ]

        if non_doc_files:
            agents.append(AgentType.SECURITY)
        
        
        arch_patterns = [
            '.py', '.ts', '.js', '.go', 'Dockerfile',
            'docker-compose', 'requirements.txt', 'package.json',
            'pyproject.toml', 'tsconfig.json', 'go.mod', 'Makefile'
        ]

        if any(f for f in non_doc_files if any(p in f for p in arch_patterns)):
            agents.append(AgentType.ARCHITECTURE)

        source_files = [f for f in non_doc_files if 'test' not in f.lower()]
        if source_files:
            agents.append(AgentType.TESTING)

        return agents
