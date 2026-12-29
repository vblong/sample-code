export function validateString(input, name) {
  if (!input || typeof input !== "string")
    throw new Error(`Invalid string: ${name}`);
  return true;
}

export function validateNumber(input, name) {
  if (!input || isNaN(Number(input)))
    throw new Error(`Invalid number: ${name}`);
  return true;
}

export function validateSortDir(input) {
  if (!input || (input !== "asc" && input !== "desc"))
    throw new Error(`Invalid sort direction: ${input}`);
}

export function validateAllowedValues(input, allowedValues) {
  if (!allowedValues.includes(input))
    throw new Error(
      `Invalid allowed value ${input}, allowed values: ${allowedValues}`
    );
}
