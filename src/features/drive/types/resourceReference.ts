export type ResourceReference = { kind: 'file'; id: string } | { kind: 'archiveEntry'; id: string; packageId?: string };

// Tagged view keys keep existing document components compatible. They are parsed
// at the API boundary and never sent as database IDs to ordinary file endpoints.
export const archiveEntryKey = (id: string) => `archive-entry:${id}`;
export function resourceReference(key: string): ResourceReference {
  if (!key.startsWith('archive-entry:')) return { kind: 'file', id: key };
  const id = key.slice('archive-entry:'.length);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Mã tài liệu không hợp lệ.');
  return { kind: 'archiveEntry', id };
}
export function fileResourcePath(key: string) {
  const ref = resourceReference(key);
  return ref.kind === 'archiveEntry' ? `/archive-entries/${ref.id}` : `/files/${ref.id}`;
}
