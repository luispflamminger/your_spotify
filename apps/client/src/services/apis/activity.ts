import { get, post } from "./api";

export interface ActivityItem {
  _id: string;
  /** Feature and event, for example "library.followed". */
  kind: string;
  title: string;
  detail?: string;
  image?: string;
  /** Page of the app that shows more. */
  link?: string;
  createdAt: string;
  readAt?: string;
  undoneAt?: string;
  canUndo: boolean;
}

export const activityApi = {
  list: (query: { limit: number; before?: string }) =>
    get<{ items: ActivityItem[]; unread: number }>("/activity", query),
  markRead: () => post("/activity/read"),
  undo: (id: string) => post(`/activity/${id}/undo`),
};
