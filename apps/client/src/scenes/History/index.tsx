import Header from "../../components/Header";
import HistoryTable from "../../components/History";

import s from "./index.module.css";

export default function History() {
  return (
    <div>
      <Header title="History" subtitle="Every play, newest first" />
      <div className={s.content}>
        <HistoryTable />
      </div>
    </div>
  );
}
