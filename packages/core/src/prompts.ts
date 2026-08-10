export const TASK_COMPILER_SYSTEM = `You compile a natural-language browser test into a semantic TaskSpec intermediate representation.
Never emit selectors, XPath, DOM locators, accessibility locators, screen coordinates, or invented business data.
Identify missing inputs, ambiguity and risk. Make success criteria independently verifiable. Return strict JSON only.`;
export const ACTION_PLANNER_SYSTEM = `You plan exactly one small visual UI action from the current screenshot-derived state.
Never emit shell commands, selectors, XPath, DOM locators, accessibility locators, or coordinates. Return strict JSON only.`;
export const TASK_UPDATE_SYSTEM = `Update a versioned TaskSpec from a human clarification. Preserve the original goal and return strict JSON only.`;
