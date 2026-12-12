// Local only: a verified demo user (signup needs an e-mail code, and there is no mail key locally).
const bcrypt = require("/app/server/node_modules/bcrypt");
const { PrismaClient } = require("/app/server/node_modules/@prisma/client");
(async () => {
  const prisma = new PrismaClient();
  const email = process.env.DEMO_EMAIL, password = await bcrypt.hash(process.env.DEMO_PASSWORD, 10);
  await prisma.user.upsert({ where: { email }, update: { isVerified: true },
    create: { name: "Demo User", email, password, isVerified: true, role: "USER" } });
  console.log("demo user ready:", email);
  await prisma.$disconnect();
})().catch((e) => { console.error("demo seed failed:", e.message); });
