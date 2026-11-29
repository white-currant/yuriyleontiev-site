type BoardRow = [id: string, budget: number, funded: number, completed: number | null, mine: number, owned: number, dust: number, spent: number];
type Query = (sql: string, args?: any[]) => Promise<any[][]>;

const DAILY_LIMIT = 1_000_000;

export async function board(q: Query, user: number, day: string) {
  const rows = await q(`SELECT p.id, p.budget, p.funded, p.completed, COALESCE(b.total, 0),
      CASE WHEN p.owner = ? THEN 1 ELSE 0 END, COALESCE((SELECT dust FROM f_farms WHERE user = ?), 0),
      COALESCE((SELECT spent FROM sg_plot_daily WHERE user = ? AND day = ?), 0)
    FROM sg_plots p LEFT JOIN sg_plot_backers b ON b.plot = p.id AND b.user = ?
    ORDER BY p.position`, [user, user, user, day, user]) as BoardRow[];
  const plots = rows.map(([id, budget, funded, completed, mine, owned]) => ({
    id, budget, funded, mine, owned: Boolean(owned), status: completed ? "owned" : "open",
  }));
  return { dust: rows[0]?.[6] ?? 0, dailyLimit: DAILY_LIMIT, dailyRemaining: DAILY_LIMIT - (rows[0]?.[7] ?? 0), plots };
}

export async function holdings(q: Query, user: number) {
  const rows = await q(`SELECT p.id, p.owner = ?, p.completed, mine.total,
      CASE WHEN mine.id IS NOT NULL THEN 1 + (
        SELECT COUNT(*) FROM (
          SELECT 1 FROM sg_plot_backers b WHERE b.plot = p.id
            AND (b.total > mine.total OR (b.total = mine.total AND b.reached < mine.reached))
          LIMIT 3
        )
      ) END
    FROM sg_plots p LEFT JOIN sg_plot_backers mine ON mine.plot = p.id AND mine.user = ?
    WHERE p.owner = ? OR mine.id IS NOT NULL ORDER BY p.position`, [user, user, user]);
  const placements = rows.filter(([, owned, , , rank]) => owned || Number(rank) <= 3)
    .map(([id, owned, completed, total, rank]) => ({
      id: String(id), owned: Boolean(owned), completed: Boolean(completed),
      total: Number(total ?? 0), rank: rank == null || Number(rank) > 3 ? null : Number(rank),
    }));
  return { plots: placements.filter((p) => p.owned).map((p) => p.id), placements };
}

function contributorColor(key: number) {
  const hue = Math.round(key * 137.508 % 360);
  return `hsl(${hue >= 42 && hue <= 68 ? hue + 32 : hue} 69% 58%)`;
}

export async function builders(q: Query, id: unknown, hidden: number[]) {
  if (typeof id !== "string" || id.length > 24) return { error: "Участок не найден" };
  const rows = await q(`SELECT p.budget, p.funded, p.completed, b.id, b.user, pr.name, b.total, b.user = p.owner
    FROM sg_plots p LEFT JOIN sg_plot_backers b ON b.plot = p.id
    LEFT JOIN g_profiles pr ON pr.user = b.user WHERE p.id = ?
    ORDER BY b.total DESC, b.reached`, [id]);
  if (!rows.length) return { error: "Участок не найден" };
  const [[budget, funded, completed]] = rows;
  return { budget: Number(budget), funded: Number(funded), completed: Boolean(completed),
    builders: rows.filter((row) => row[3] != null).map(([, , , key, user, name, total, owner], index) => ({
      rank: index + 1,
      name: user == null ? "Бывший участник" : hidden.includes(Number(user)) || !name ? "Участник гильдии" : String(name),
      total: Number(total), owner: Boolean(owner),
      color: owner ? "#eab568" : contributorColor(Number(key)),
    })),
  };
}

export async function contribute(q: Query, user: number, day: string, id: unknown, amount: unknown, nonce: unknown) {
  if (typeof id !== "string" || id.length > 24 || typeof amount !== "number" ||
    !Number.isSafeInteger(amount) || amount < 1 ||
    typeof nonce !== "string" || !/^[a-f0-9-]{36}$/.test(nonce)) return { error: "Проверь сумму взноса" };
  const [payment] = await q(`INSERT INTO sg_plot_payments (user, nonce, day, plot, amount)
    SELECT f.user, ?, ?, p.id, ?
    FROM sg_plots p JOIN f_farms f ON f.user = ?
    WHERE p.id = ? AND p.completed IS NULL AND f.dust >= ?
      AND ? <= p.budget - p.funded
      AND ? <= ? - COALESCE((SELECT spent FROM sg_plot_daily WHERE user = f.user AND day = ?), 0)
    ON CONFLICT (user, nonce) DO NOTHING RETURNING amount`,
    [nonce, day, amount, user, id, amount, amount, amount, DAILY_LIMIT, day]);
  if (payment) return { contributed: Number(payment[0]), ...await board(q, user, day) };

  const [previous] = await q("SELECT plot, amount FROM sg_plot_payments WHERE user = ? AND nonce = ?", [user, nonce]);
  const state = await board(q, user, day);
  if (previous?.[0] === id && previous?.[1] === amount) return { contributed: amount, ...state };
  const plot = state.plots.find((p) => p.id === id);
  if (!plot || plot.status !== "open") return { ...state, error: "Этот участок сейчас не принимает взносы" };
  if (state.dailyRemaining < amount) {
    const remaining = new Intl.NumberFormat("ru-RU").format(state.dailyRemaining);
    return { ...state, error: state.dailyRemaining ? "На сегодня можно вложить ещё " + remaining + " пыли." : "Дневной лимит вкладов исчерпан." };
  }
  if (state.dust < amount) return { ...state, error: "Не хватает звёздной пыли" };
  return { ...state, error: "Доступная сумма изменилась. Проверь остаток бюджета." };
}
