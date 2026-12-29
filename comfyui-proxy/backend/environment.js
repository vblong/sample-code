export const prodMode = () => {
  return process.argv?.[2] === "production";
};
