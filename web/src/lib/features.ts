"use client";

import type { FeatureHooks } from "@/extensions/contracts";
import * as features from "@site/features";

export const { useFeature, useFeatureState } = features satisfies FeatureHooks;
