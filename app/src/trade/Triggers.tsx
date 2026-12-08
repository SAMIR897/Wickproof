// Edit the take profit and stop loss of an open position.
import { useState } from "react";
import type { MarketInfo } from "../chain/config";
import type { Trader } from "../chain/wickproof";
import { pnl } from "../lib/math";
import { signedUsd, usd } from "../lib/format";
import { Modal } from "../ui/Modal";

type Props = { m: MarketInfo; a: Trader; mark: number; busy: string | null; onSave: (tp: number, sl: number) => Promise<boolean>; onDone: () => void };

export function Triggers({ m, a, mark, busy, onSave, onDone }: Props) {
  const [tp, setTp] = useState(a.takeProfit ? a.takeProfit.toFixed(m.digits) : "");
  const [sl, setSl] = useState(a.stopLoss ? a.stopLoss.toFixed(m.digits) : "");
  const long = a.position > 0;
  const t = Number(tp);
  const s = Number(sl);
  const wrong = t && (long ? t <= mark : t >= mark) ? `Take profit must be ${long ? "above" : "below"} the mark.` : s && (long ? s >= mark : s <= mark) ? `Stop loss must be ${long ? "below" : "above"} the mark.` : "";
  const result = (p: number) => (p ? `${signedUsd(pnl(a.position, a.entryPrice, p))} at that price` : "Not set");
  const save = async (x: number, y: number) => (await onSave(x, y)) && onDone();
  return (
    <Modal title="Take profit and stop loss" onClose={onDone}>
      <p className="modal-note">
        {long ? "Long" : "Short"} {m.title.toLowerCase()}, entry {usd(a.entryPrice, m.digits)}, mark {usd(mark, m.digits)}. The whole position closes when the mark gets there.
      </p>
      <label className="field">
        <span>Take profit</span>
        <input inputMode="decimal" autoFocus value={tp} onChange={(e) => setTp(e.target.value)} placeholder="none" />
        <em>USD</em>
      </label>
      <p className={`under ${t ? "pos" : ""}`}>{result(t)}</p>
      <label className="field">
        <span>Stop loss</span>
        <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder="none" />
        <em>USD</em>
      </label>
      <p className={`under ${s ? "neg" : ""}`}>{result(s)}</p>
      {wrong && <p className="problem">{wrong}</p>}
      <div className="modal-row">
        <button className="btn btn-ghost" disabled={!!busy || (!a.takeProfit && !a.stopLoss)} onClick={() => save(0, 0)}>
          Remove both
        </button>
        <button className="btn" disabled={!!busy || !!wrong} onClick={() => save(t || 0, s || 0)}>
          {busy === "triggers" ? "Saving…" : "Save"}
        </button>
      </div>
    </Modal>
  );
}
