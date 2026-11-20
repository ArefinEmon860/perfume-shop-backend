import nodemailer from "nodemailer";

// Credentials come from .env (never hard-code them).
// If EMAIL_USER / EMAIL_PASS are missing, the email is printed in the console
// so you can still develop locally (OTP flows keep working).
export const sendEmail = async (to, subject, html) => {
  const { EMAIL_USER, EMAIL_PASS } = process.env;

  if (!EMAIL_USER || !EMAIL_PASS) {
    console.log("\n[email:dev] ------------------------------");
    console.log(`To: ${to}\nSubject: ${subject}\n${html}`);
    console.log("-------------------------------------------\n");
    return;
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
  });

  await transporter.sendMail({
    from: `"Perfume Shop Bangladesh" <${EMAIL_USER}>`,
    to,
    subject,
    html,
  });
};

const wrap = (title, body) => `
  <div style="font-family:'Segoe UI',Tahoma,Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #ece7dc;border-radius:16px;overflow:hidden;background:#fffdf8">
    <div style="padding:24px 28px;background:#12142b;color:#f3eee3">
      <div style="font-size:22px;letter-spacing:.5px">Perfume <i style="color:#d4a853">Shop</i></div>
      <div style="font-size:11px;letter-spacing:3px;color:#d4a853;margin-top:4px">BANGLADESH</div>
    </div>
    <div style="padding:28px">
      <h2 style="margin:0 0 12px;color:#12142b">${title}</h2>
      ${body}
    </div>
    <div style="padding:14px 28px;background:#f4efe4;color:#8a826f;font-size:12px;text-align:center">
      &copy; ${new Date().getFullYear()} Perfume Shop Bangladesh
    </div>
  </div>`;

export const otpTemplate = (title, otp) =>
  wrap(
    title,
    `<p style="color:#444">Use this code to continue. It expires in 5 minutes.</p>
     <div style="font-size:34px;letter-spacing:10px;font-weight:700;color:#7a5a1c;margin:18px 0">${otp}</div>
     <p style="color:#888;font-size:13px">If you did not request this, you can ignore this email.</p>`
  );

export const orderTemplate = (order) =>
  wrap(
    `Order ${order.orderNo} received`,
    `<p style="color:#444">Thanks ${order.customer.name}, we have received your order and will confirm it shortly.</p>
     <table style="width:100%;border-collapse:collapse;font-size:14px;color:#333">
      ${order.items
        .map(
          (i) =>
            `<tr><td style="padding:6px 0">${i.name} &times; ${i.quantity}</td><td style="text-align:right">৳${(i.price * i.quantity).toLocaleString("en-US")}</td></tr>`
        )
        .join("")}
      <tr><td style="padding-top:10px;border-top:1px solid #eee">Delivery</td><td style="text-align:right;border-top:1px solid #eee;padding-top:10px">৳${order.deliveryCharge}</td></tr>
      <tr><td style="font-weight:700">Total</td><td style="text-align:right;font-weight:700">৳${order.total.toLocaleString("en-US")}</td></tr>
     </table>
     <p style="color:#666;font-size:13px;margin-top:16px">Payment: ${order.paymentMethod.toUpperCase()}</p>`
  );

const STATUS_COPY = {
  confirmed: "Your order has been confirmed and is being prepared.",
  shipped: "Good news, your order is on its way to you.",
  delivered: "Your order has been delivered. We hope you love it.",
  cancelled: "Your order has been cancelled. If you did not ask for this, please contact us.",
};

export const statusTemplate = (order) =>
  wrap(
    `Order ${order.orderNo} is ${order.status}`,
    `<p style="color:#444">Hi ${order.customer.name}, ${STATUS_COPY[order.status] || `your order status is now ${order.status}.`}</p>
     <p style="color:#666;font-size:13px;margin-top:16px">Order total: ৳${order.total.toLocaleString("en-US")}</p>
     <p style="color:#888;font-size:13px">You can track it any time with your order number and phone number.</p>`
  );
