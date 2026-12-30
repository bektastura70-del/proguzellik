import { Body, Controller, Get, HttpCode, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { AllowInactive, CurrentTenant, Public, Roles, TenantInfo } from "../../common/decorators";
import { ZodPipe } from "../../common/zod.pipe";
import { StoreBillingService } from "./store-billing.service";

const platformSchema = z.enum(["ios", "android"]);
const verifySchema = z.object({ platform: platformSchema, token: z.string().trim().min(5).max(2000) });
const appleNotificationSchema = z.object({ signedPayload: z.string().min(20).max(100_000) });
const googlePushSchema = z.object({ message: z.object({ data: z.string().max(20_000) }) });

const decode = (b64: string) => {
  try {
    return JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

@Controller()
export class StoreController {
  constructor(private readonly store: StoreBillingService) {}

  @Get("subscription/store")
  @AllowInactive()
  @Roles("OWNER")
  options(@CurrentTenant() t: TenantInfo, @Query("platform", new ZodPipe(platformSchema)) platform: z.infer<typeof platformSchema>) {
    return this.store.options(t, platform);
  }

  @Post("subscription/store/verify")
  @HttpCode(200)
  @AllowInactive()
  @Roles("OWNER")
  verify(@CurrentTenant() t: TenantInfo, @Body(new ZodPipe(verifySchema)) b: z.infer<typeof verifySchema>) {
    return this.store.verify(t, b.platform, b.token);
  }

  /** App Store Server Notifications V2 */
  @Public()
  @Post("billing/store/apple")
  @HttpCode(200)
  apple(@Body(new ZodPipe(appleNotificationSchema)) b: z.infer<typeof appleNotificationSchema>) {
    const payload = decode(b.signedPayload.split(".")[1] ?? "");
    const tx = decode(String(payload?.data?.signedTransactionInfo ?? "").split(".")[1] ?? "");
    const id = tx?.originalTransactionId;
    return typeof id === "string" && /^\d{1,40}$/.test(id) ? this.store.notified("ios", id) : { ignored: true };
  }

  /** Google Real-time developer notifications (Pub/Sub push); adresteki ?token= paylaşılan gizli anahtardır. */
  @Public()
  @Post("billing/store/google")
  @HttpCode(200)
  google(@Query("token") token: string | undefined, @Body(new ZodPipe(googlePushSchema)) b: z.infer<typeof googlePushSchema>) {
    this.store.assertGooglePushToken(token);
    const purchase = decode(b.message.data)?.subscriptionNotification?.purchaseToken;
    return typeof purchase === "string" && purchase.length <= 2000 ? this.store.notified("android", purchase) : { ignored: true };
  }
}
