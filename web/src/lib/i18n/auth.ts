export type AuthMessages = typeof import("./messages/zh-CN/auth.json");
export type AuthKey = keyof AuthMessages;
export const authCookie = "inkyla-auth-language";
export type AuthText = ReturnType<typeof import("./catalogs").auth.useText>;
