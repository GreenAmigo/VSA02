/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as admin from "../admin.js";
import type * as agreedVerdictData from "../agreedVerdictData.js";
import type * as agreedVerdicts from "../agreedVerdicts.js";
import type * as branding from "../branding.js";
import type * as clarificationData from "../clarificationData.js";
import type * as clarifications from "../clarifications.js";
import type * as commercial from "../commercial.js";
import type * as commercialMaths from "../commercialMaths.js";
import type * as conflictData from "../conflictData.js";
import type * as conflicts from "../conflicts.js";
import type * as dashboard from "../dashboard.js";
import type * as deadlines from "../deadlines.js";
import type * as evidenceLinks from "../evidenceLinks.js";
import type * as identityEmail from "../identityEmail.js";
import type * as importLimits from "../importLimits.js";
import type * as projectAccess from "../projectAccess.js";
import type * as projectVendors from "../projectVendors.js";
import type * as projectViews from "../projectViews.js";
import type * as report from "../report.js";
import type * as requirements from "../requirements.js";
import type * as scoreTotals from "../scoreTotals.js";
import type * as scorerHistory from "../scorerHistory.js";
import type * as scorerNames from "../scorerNames.js";
import type * as scores from "../scores.js";
import type * as scoringScale from "../scoringScale.js";
import type * as security from "../security.js";
import type * as selection from "../selection.js";
import type * as selectionStage from "../selectionStage.js";
import type * as todo from "../todo.js";
import type * as vendorAnswerBackfill from "../vendorAnswerBackfill.js";
import type * as vendorAnswers from "../vendorAnswers.js";
import type * as vendorDeadlines from "../vendorDeadlines.js";
import type * as vendorHistoryBackfill from "../vendorHistoryBackfill.js";
import type * as workspaceSeed from "../workspaceSeed.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  admin: typeof admin;
  agreedVerdictData: typeof agreedVerdictData;
  agreedVerdicts: typeof agreedVerdicts;
  branding: typeof branding;
  clarificationData: typeof clarificationData;
  clarifications: typeof clarifications;
  commercial: typeof commercial;
  commercialMaths: typeof commercialMaths;
  conflictData: typeof conflictData;
  conflicts: typeof conflicts;
  dashboard: typeof dashboard;
  deadlines: typeof deadlines;
  evidenceLinks: typeof evidenceLinks;
  identityEmail: typeof identityEmail;
  importLimits: typeof importLimits;
  projectAccess: typeof projectAccess;
  projectVendors: typeof projectVendors;
  projectViews: typeof projectViews;
  report: typeof report;
  requirements: typeof requirements;
  scoreTotals: typeof scoreTotals;
  scorerHistory: typeof scorerHistory;
  scorerNames: typeof scorerNames;
  scores: typeof scores;
  scoringScale: typeof scoringScale;
  security: typeof security;
  selection: typeof selection;
  selectionStage: typeof selectionStage;
  todo: typeof todo;
  vendorAnswerBackfill: typeof vendorAnswerBackfill;
  vendorAnswers: typeof vendorAnswers;
  vendorDeadlines: typeof vendorDeadlines;
  vendorHistoryBackfill: typeof vendorHistoryBackfill;
  workspaceSeed: typeof workspaceSeed;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
