import { create } from "zustand";
import { cairoParts } from "./format";

const now = cairoParts();

type MonthState = {
  year: number;
  month: number;
  /** He picked a month himself, so the app stops dragging him back to today's. */
  pinned: boolean;
  setMonth: (year: number, month: number) => void;
  pin: () => void;
  /** The calendar moved on: show the current month again. */
  followCurrentMonth: () => void;
};

export const useMonth = create<MonthState>((set) => ({
  year: now.year,
  month: now.month,
  pinned: false,
  setMonth: (year, month) => set({ year, month, pinned: true }),
  pin: () => set({ pinned: true }),
  followCurrentMonth: () => {
    const current = cairoParts();
    set({ year: current.year, month: current.month, pinned: false });
  },
}));
