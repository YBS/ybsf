const fs = require("fs");
const path = require("path");

const XMLNS = "http://soap.sforce.com/2006/04/metadata";

const EMPTY_CONTAINER_TYPES = [
  {
    typeName: "Workflow",
    relativeDir: "workflows",
    suffix: ".workflow-meta.xml",
    rootElementName: "Workflow",
  },
  {
    typeName: "SharingRules",
    relativeDir: "sharingRules",
    suffix: ".sharingRules-meta.xml",
    rootElementName: "SharingRules",
  },
  {
    typeName: "AssignmentRules",
    relativeDir: "assignmentRules",
    suffix: ".assignmentRules-meta.xml",
    rootElementName: "AssignmentRules",
  },
  {
    typeName: "AutoResponseRules",
    relativeDir: "autoResponseRules",
    suffix: ".autoResponseRules-meta.xml",
    rootElementName: "AutoResponseRules",
  },
];

function buildEmptyContainerXml(rootElementName) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${rootElementName} xmlns="${XMLNS}"/>`,
    "",
  ].join("\n");
}

const EMPTY_CONTAINER_XML_BY_TYPE = Object.fromEntries(
  EMPTY_CONTAINER_TYPES.map((typeInfo) => [
    typeInfo.typeName,
    buildEmptyContainerXml(typeInfo.rootElementName),
  ])
);

function runEmptyObjectContainersTransform({ manifestMembersByType, forceAppDir }) {
  const summary = {
    id: "emptyObjectContainers",
    scannedFiles: 0,
    writtenFiles: 0,
    changedFiles: 0,
    removedEntries: 0,
    skipped: false,
  };

  let sawContainerType = false;

  for (const typeInfo of EMPTY_CONTAINER_TYPES) {
    if (!manifestMembersByType.has(typeInfo.typeName)) {
      continue;
    }
    sawContainerType = true;

    const members = manifestMembersByType.get(typeInfo.typeName) || [];
    const dirPath = path.join(forceAppDir, "main", "default", typeInfo.relativeDir);
    const stubXml = EMPTY_CONTAINER_XML_BY_TYPE[typeInfo.typeName];

    for (const member of members) {
      const objectName = String(member || "").trim();
      if (!objectName || objectName === "*") {
        continue;
      }

      const filePath = path.join(dirPath, `${objectName}${typeInfo.suffix}`);
      summary.scannedFiles += 1;
      if (fs.existsSync(filePath)) {
        continue;
      }

      fs.mkdirSync(dirPath, { recursive: true });
      fs.writeFileSync(filePath, stubXml, "utf8");
      summary.writtenFiles += 1;
      summary.changedFiles += 1;
    }
  }

  if (!sawContainerType) {
    summary.skipped = true;
  }

  return summary;
}

module.exports = {
  id: "emptyObjectContainers",
  run: runEmptyObjectContainersTransform,
  EMPTY_CONTAINER_TYPES,
  EMPTY_CONTAINER_XML_BY_TYPE,
};
