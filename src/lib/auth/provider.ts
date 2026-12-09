import { prisma } from "../db";
import { ApiError } from "../errors";
import { verifyPassword } from "./password";

/** 認証方式の差し替え口。既存の共通IdP（OIDC）が使えるようになったら OidcAuthAdapter を追加する。 */
export interface AuthProvider {
  readonly issuer: string;
  authenticate(input: { email: string; password: string }): Promise<{ userId: string }>;
}

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export class LocalAuthAdapter implements AuthProvider {
  readonly issuer = "local";
  async authenticate({ email, password }: { email: string; password: string }) {
    const normalized = email.trim().toLowerCase();
    const since = new Date(Date.now() - LOCK_MINUTES * 60_000);
    const failures = await prisma.loginFailure.count({ where: { email: normalized, createdAt: { gte: since } } });
    if (failures >= MAX_FAILURES) throw new ApiError("RATE_LIMITED", `ログイン試行が多すぎます。${LOCK_MINUTES}分後にもう一度お試しください。`);
    const user = await prisma.user.findUnique({ where: { authIssuer_authSubject: { authIssuer: this.issuer, authSubject: normalized } } });
    const okPw = user?.passwordHash ? await verifyPassword(user.passwordHash, password) : false;
    if (!user || !okPw) {
      await prisma.loginFailure.create({ data: { email: normalized, userId: user?.id } });
      throw new ApiError("UNAUTHENTICATED", "メールアドレスかパスワードが違います。5回失敗すると15分間ロックされます。");
    }
    await prisma.loginFailure.deleteMany({ where: { email: normalized } });
    return { userId: user.id };
  }
}

export const authProvider: AuthProvider = new LocalAuthAdapter();
export const oidcConfigured = () => Boolean(process.env.OIDC_ISSUER && process.env.OIDC_CLIENT_ID);
