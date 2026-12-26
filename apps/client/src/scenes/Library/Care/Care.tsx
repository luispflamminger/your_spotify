import { Link } from "react-router-dom";

import { CareRuleOverview } from "../../../services/apis/library";
import {
  Artwork,
  ErrorState,
  formatCount,
  LinkButton,
  Section,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { ModeSwitch } from "./ModeSwitch";
import { RULES } from "./rules";

import s from "./Care.module.css";

interface CareProps {
  query: ReturnType<typeof useQuery<{ rules: CareRuleOverview[] }>>;
  onChange: () => void;
}

/** All rules with their suggestions and modes. */
export function Care({ query: { data, error, refetch }, onChange }: CareProps) {
  if (!data) {
    return error ? (
      <ErrorState what="the suggestions" onRetry={refetch} />
    ) : (
      <SkeletonRows count={6} />
    );
  }
  const open = data.rules.reduce((sum, rule) => sum + rule.open, 0);
  return (
    <Section
      title={
        open === 0
          ? "Your library is in good order"
          : `${formatCount(open)} ${open === 1 ? "thing does" : "things do"} not fit together`
      }
      description="Each rule compares your liked songs, saved albums, followed artists and plays. Nothing changes in Spotify until you accept it or turn on the automatic mode.">
      <ul className={s.rules}>
        {data.rules.map((rule) => (
          <RuleRow key={rule.id} rule={rule} onChange={onChange} />
        ))}
      </ul>
    </Section>
  );
}

function RuleRow({
  rule,
  onChange,
}: {
  rule: CareRuleOverview;
  onChange: () => void;
}) {
  const { title, description } = RULES[rule.id];
  const to = `/library/care/${rule.id}`;
  return (
    <li className={s.rule} data-off={rule.mode === "off" || undefined}>
      <span className={s.count}>
        {rule.mode === "off" ? "–" : formatCount(rule.open)}
      </span>
      <div className={s.texts}>
        <h3>
          <Link to={to}>{title}</Link>
        </h3>
        <p>{description}</p>
      </div>
      <div className={s.sample} aria-hidden>
        {rule.sample.map(({ id, kind, name, image }) => (
          <Artwork
            key={id}
            images={image}
            name={name}
            size={44}
            round={kind === "artist"}
          />
        ))}
      </div>
      <div className={s.controls}>
        <ModeSwitch
          // Without a key, the switch could show an old choice.
          key={rule.mode}
          rule={rule}
          onChange={onChange}
          size="sm"
        />
        <LinkButton
          to={to}
          size="sm"
          variant={rule.open > 0 ? "secondary" : "ghost"}
          aria-label={`Review: ${title}`}>
          {rule.open > 0 ? "Review" : "Open"}
        </LinkButton>
      </div>
    </li>
  );
}
