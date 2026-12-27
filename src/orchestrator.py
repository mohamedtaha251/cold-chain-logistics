import sys
from pathlib import Path
from typing import Annotated, TypedDict

from langchain_core.messages import BaseMessage, SystemMessage
from langchain_core.runnables import Runnable, RunnableConfig
from langgraph.graph import StateGraph, START
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode, tools_condition
from langgraph.checkpoint.memory import MemorySaver

# ==========================================
# 1. SETUP & PATH RESOLUTION
# ==========================================
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parents[0]

if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from src.agent_tools import query_telemetry_db, fetch_corridor_conditions, search_compliance_sop
from src.config import get_settings
from src.llm_registry import build_chat_model, get_model_spec, resolve_thinking_level


class AgentState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]


# ==========================================
# 2. LAZY, CACHE-BACKED MODEL RESOLUTION
# ==========================================
settings = get_settings()
fde_tools = [query_telemetry_db, fetch_corridor_conditions, search_compliance_sop]
_BOUND_LLM_CACHE: dict[tuple[str, str | None], Runnable] = {}


def get_bound_llm(model_id: str | None = None, thinking_level: str | None = None) -> Runnable:
    """Resolve the active ModelSpec and return its cached tool-bound LLM."""
    resolved_id = model_id or settings.default_model_id
    spec = get_model_spec(resolved_id)
    effective_thinking = resolve_thinking_level(spec, thinking_level)
    cache_key = (spec.id, effective_thinking)
    if cache_key not in _BOUND_LLM_CACHE:
        client = build_chat_model(spec, settings, thinking_level=effective_thinking)
        _BOUND_LLM_CACHE[cache_key] = client.bind_tools(fde_tools)
    return _BOUND_LLM_CACHE[cache_key]


# ==========================================
# 3. GRAPH ARCHITECTURE ASSEMBLY
# ==========================================
def reasoning_node(state: AgentState, config: RunnableConfig):
    configurable = (config or {}).get("configurable") or {}
    model_id = configurable.get("model_id") or settings.default_model_id
    thinking_level = configurable.get("thinking_level")
    bound_llm = get_bound_llm(model_id=model_id, thinking_level=thinking_level)
    response = bound_llm.invoke(state["messages"])
    return {"messages": [response]}


print("Compiling LangGraph FDE Orchestrator...")
graph_builder = StateGraph(AgentState)
graph_builder.add_node("reasoner", reasoning_node)
graph_builder.add_node("tools", ToolNode(fde_tools))

graph_builder.add_edge(START, "reasoner")
graph_builder.add_conditional_edges("reasoner", tools_condition)
graph_builder.add_edge("tools", "reasoner")

fde_agent = graph_builder.compile(checkpointer=MemorySaver())


# ==========================================
# 4. CHAT LOOP TESTING PANEL
# ==========================================
if __name__ == "__main__":
    print("\n" + "=" * 55)
    print("FDE Supply Chain Orchestrator State Machine Online")
    print(f"   Configured Execution: [Model: {settings.default_model_id}] -> [Embeddings: {settings.embeddings_model}]")
    print("=" * 55 + "\n")

    # Load the business-structured system prompt from the external file
    prompt_path = project_root / "src" / "prompts" / "system_prompt.txt"
    try:
        with open(prompt_path, "r", encoding="utf-8") as f:
            system_instructions = f.read()
    except FileNotFoundError:
        print(f"Error: Could not find {prompt_path}")
        system_instructions = "You are a helpful AI assistant."

    system_prompt = SystemMessage(content=system_instructions)

    thread_config = {
        "configurable": {
            "thread_id": "production_test_1",
            "model_id": settings.default_model_id,
        }
    }
    first_turn = True

    while True:
        user_input = input("\nDispatcher > ")
        if user_input.lower() in ["exit", "quit"]:
            break

        messages = [system_prompt, ("user", user_input)] if first_turn else [("user", user_input)]
        first_turn = False

        events = fde_agent.stream(
            {"messages": messages},
            config=thread_config,
            stream_mode="updates",
        )
        for event in events:
            for node_name, node_state in event.items():
                if node_name == "tools":
                    print("   [System] Retrieving external data elements via ToolNode...")
                elif node_name == "reasoner":
                    latest_msg = node_state["messages"][-1]
                    if latest_msg.content:
                        if isinstance(latest_msg.content, list):
                            text = "".join(
                                block.get("text", "")
                                for block in latest_msg.content
                                if isinstance(block, dict) and block.get("type") == "text"
                            )
                        else:
                            text = str(latest_msg.content)
                        if text.strip():
                            print(f"\nFDE Agent:\n{text}")
