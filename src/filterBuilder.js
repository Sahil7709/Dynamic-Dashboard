import OPERATORS from "./operators.js";

function buildMatch(filters = []) {
  const match = {};

  filters.forEach(f => {
     console.log("Incoming filter:", JSON.stringify(f, null, 2));
    
    if (f.operator === 'eq' && (f.value === '' || f.value === null || f.value === undefined)) {
      console.log(`Skipping 'All ${f.field}' filter - showing all values`);
      return; // Skip this filter to show all values
    }

    if (!OPERATORS[f.operator]) {
      console.log("Inside buildMatch", f.operator);

      throw new Error(`Operator not allowed: ${f.operator}`);
    }

    const condition = OPERATORS[f.operator](f.value);
    console.log("Condition for filter", f, "is", condition);

    if (!match[f.field]) {
      match[f.field] = condition;
    } else {
      Object.assign(match[f.field], condition);
    }
  });

  console.log(
  "FINAL MongoDB $match object:",
  JSON.stringify(match, null, 2)
);

  return match;
}

export default buildMatch;