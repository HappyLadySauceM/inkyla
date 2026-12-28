"use client";

import { createContext, useContext } from "react";
import type { Locale } from "./locale";

export const AdminLanguage = createContext<Locale>("zh-CN");
export const useAdminLocale = () => useContext(AdminLanguage);
