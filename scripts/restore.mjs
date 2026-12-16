// Import this function only from an administrative D1 client with exclusive access.
export async function restore(db, day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw Error("Dia inválido");
  const before = await db
    .prepare("SELECT COUNT(*) AS total FROM nubia_backup WHERE day=?")
    .bind(day)
    .first();
  if (!before.total) throw Error("Cópia ausente ou vazia");
  await db.batch([
    db
      .prepare(
        "UPDATE nubia_revision SET rev=CASE WHEN (SELECT count(*) FROM nubia_backup WHERE day=?)=? THEN rev+1 ELSE -1 END",
      )
      .bind(day, before.total),
    db.prepare("DELETE FROM nubia_data"),
    db
      .prepare(
        "INSERT INTO nubia_data SELECT kind,id,doc FROM nubia_backup WHERE day=?",
      )
      .bind(day),
  ]);
}
