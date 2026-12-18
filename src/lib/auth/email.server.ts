import { createTransport } from "nodemailer";

type ResetEmail = {
  to: string;
  url: string;
};

// The reset mail goes out through the app owner's Gmail account: a Gmail app
// password authenticates SMTP as that account, so the message is signed by
// Google itself (SPF/DKIM aligned) instead of arriving from a third-party
// sender and landing in spam.
const DEFAULT_USER = "Mhmad.elbdry@gmail.com";

function mailer() {
  const user = process.env.GMAIL_USER?.trim() || DEFAULT_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  if (!pass) {
    throw new Error("إعداد البريد غير مكتمل: أضف GMAIL_APP_PASSWORD في Vercel");
  }

  return {
    user,
    transport: createTransport({
      host: "smtp.gmail.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user, pass },
    }),
  };
}

export async function sendPasswordResetEmail({ to, url }: ResetEmail): Promise<void> {
  const { user, transport } = mailer();

  try {
    await transport.sendMail({
      from: `"مصاريفي" <${user}>`,
      to,
      subject: "إعادة ضبط كلمة مرور مصاريفي",
      text: `مرحبًا،\n\nاضغط على الرابط التالي لتعيين كلمة مرور جديدة لحساب مصاريفي:\n${url}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة. صلاحية الرابط محدودة.`,
      html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>إعادة ضبط كلمة المرور</h2><p>اضغط على الزر التالي لتعيين كلمة مرور جديدة لحساب مصاريفي:</p><p><a href="${url}" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">تعيين كلمة مرور جديدة</a></p><p>إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة. صلاحية الرابط محدودة.</p></div>`,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`تعذر إرسال رسالة الاستعادة ${detail}`.trim());
  }
}
