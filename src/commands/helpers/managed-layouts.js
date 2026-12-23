// `sf project generate manifest` and `sf org list metadata` report a packaged
// layout as "Object-Layout Name", but retrieve only accepts
// "Object-ns__Layout Name". Local layouts keep their plain name, so only the
// org listing's package details can tell the two apart.

function splitLayoutName(fullName) {
  const text = String(fullName || "");
  const idx = text.indexOf("-");
  if (idx <= 0) {
    return null;
  }
  return { objectName: text.slice(0, idx), layoutName: text.slice(idx + 1) };
}

function qualifyManagedLayoutMembers(members, listMetadataRecords) {
  const qualifiedByName = new Map();
  const localNames = new Set();
  for (const record of listMetadataRecords || []) {
    const fullName = String((record && record.fullName) || "");
    const parts = splitLayoutName(fullName);
    if (!parts) {
      continue;
    }
    const namespace = record.namespacePrefix;
    const isInstalled = String(record.manageableState || "").startsWith("installed");
    if (!namespace || !isInstalled) {
      localNames.add(fullName);
      continue;
    }
    const prefix = `${namespace}__`;
    const qualified = parts.layoutName.startsWith(prefix)
      ? fullName
      : `${parts.objectName}-${prefix}${parts.layoutName}`;
    if (!qualifiedByName.has(fullName)) {
      qualifiedByName.set(fullName, new Set());
    }
    qualifiedByName.get(fullName).add(qualified);
  }

  const out = new Set();
  for (const member of members || []) {
    const qualified = qualifiedByName.get(member);
    if (!qualified) {
      out.add(member);
      continue;
    }
    for (const name of qualified) {
      out.add(name);
    }
    // A local layout can share its name with a packaged one.
    if (localNames.has(member)) {
      out.add(member);
    }
  }
  return Array.from(out);
}

// Reverses the qualification, for comparing against raw discovery names.
function unqualifyLayoutMember(fullName) {
  const parts = splitLayoutName(fullName);
  if (!parts) {
    return fullName;
  }
  return `${parts.objectName}-${parts.layoutName.replace(/^[A-Za-z][A-Za-z0-9_]*?__/, "")}`;
}

module.exports = {
  qualifyManagedLayoutMembers,
  unqualifyLayoutMember,
};
