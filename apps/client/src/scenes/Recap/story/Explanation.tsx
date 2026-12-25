import { Recap, RecapSlide } from "../../../services/apis/recap";
import { Dialog } from "../../../ui";
import { periodTitle } from "../format";
import { definitionOf } from "../slides/registry";

import s from "./Explanation.module.css";

interface ExplanationProps {
  open: boolean;
  onClose: () => void;
  slide: RecapSlide;
  recap: Recap;
}

/** Says how the numbers of a slide were made, and shows them as a receipt. */
export function Explanation({ open, onClose, slide, recap }: ExplanationProps) {
  const { text, rows } = definitionOf(slide).explain(slide, recap);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="How is this calculated?"
      description={text}
      width={440}>
      <div className={s.receipt}>
        <p>{periodTitle(recap.period)}</p>
        <dl>
          {rows.map(([label, value], index) => (
            <div key={index}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className={s.zone}>Times in {recap.timezone.replace("_", " ")}</p>
      </div>
    </Dialog>
  );
}
