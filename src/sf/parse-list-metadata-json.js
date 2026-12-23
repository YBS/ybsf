function parseListMetadataRecords(rawJson) {
  const parsed = JSON.parse(rawJson);
  const result = parsed.result;
  return Array.isArray(result)
    ? result
    : Array.isArray(result?.metadataObjects)
      ? result.metadataObjects
      : [];
}

function parseListMetadataJson(rawJson) {
  const names = [];
  for (const row of parseListMetadataRecords(rawJson)) {
    const fullName = row?.fullName || row?.FullName || row?.fileName || row?.FileName;
    if (typeof fullName === "string" && fullName.trim().length > 0) {
      names.push(fullName.trim());
    }
  }
  return names;
}

module.exports = {
  parseListMetadataRecords,
  parseListMetadataJson,
};
