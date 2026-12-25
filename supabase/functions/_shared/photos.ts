// Removes the photos of one free site from Storage, except those to keep. By folder, so one left behind by a failed save
// goes too. Throws when Storage doesn't answer: a public photo must never be forgotten.
// deno-lint-ignore no-explicit-any
export async function wipePhotos(admin: any, slug: string, keep: string[] = []): Promise<void> {
  const bucket = admin.storage.from('sites');
  const { data, error } = await bucket.list(slug, { limit: 1000 });
  const paths = ((data ?? []) as { name: string }[]).map((f) => `${slug}/${f.name}`).filter((p) => !keep.includes(p));
  const failed = error ?? (paths.length ? (await bucket.remove(paths)).error : null);
  if (failed) throw new Error(`photos of ${slug}: ${failed.message}`);
}
