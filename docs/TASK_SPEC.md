# TaskSpec intermediate representation

`TaskSpec` is a versioned, Zod-validated intermediate representation between natural language and execution. It contains a normalized goal, independently testable success criteria, constraints, variables, assumptions, ambiguities and semantic steps.

Semantic steps describe business goals and postconditions. They never contain selectors, XPath, coordinates, DOM assumptions, or precomputed click sequences. The action planner sees only a compact state summary after the runtime captures the current visual observation.

Clarification produces a new database row with `version`, `parentVersion`, `changeReason` and creation time; it never overwrites the previous specification.
