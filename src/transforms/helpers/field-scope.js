function normalizeFieldScopeName(fullFieldName) {
  const text = String(fullFieldName || "").trim();
  if (!text.includes(".")) {
    return text;
  }
  if (text.startsWith("Event.") || text.startsWith("Task.")) {
    const fieldName = text.split(".", 2)[1];
    return `Activity.${fieldName}`;
  }
  if (text.startsWith("PersonAccount.")) {
    const fieldName = text.split(".", 2)[1];
    return `Account.${fieldName}`;
  }
  return text;
}

const normalizeActivityFieldName = normalizeFieldScopeName;

module.exports = {
  normalizeFieldScopeName,
  normalizeActivityFieldName,
};
