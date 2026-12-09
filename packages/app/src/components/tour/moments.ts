// What the start moments show right now, for the other overlays that must wait their turn (the
// update dialog holds back while "What's new" or a tour is up). Written by StartMoments.tsx.
import { create } from "zustand";

export const useStartMoment = create<{ showing: null | "news" | "tour" }>()(() => ({ showing: null }));
