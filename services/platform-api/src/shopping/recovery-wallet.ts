import { type Prisma, type PaymentIntent, type PaymentRefund } from "@bazaara/db";
import { postJournal } from "@bazaara/ledger";
import { AppError } from "../errors.js";

async function available(tx: Prisma.TransactionClient, accountId: string) {
  const balances = await tx.ledgerEntry.groupBy({ by: ["direction"], where: {accountId}, _sum:{amountMinor:true} });
  return balances.reduce((total, row) => total + (row.direction === "CREDIT" ? 1n : -1n) * (row._sum.amountMinor ?? 0n), 0n);
}

export async function captureCheckoutWalletTx(tx: Prisma.TransactionClient, intent: PaymentIntent, userId: string) {
  const wallet = await tx.wallet.findUnique({ where: {ownerKey_currency:{ownerKey:"user:"+userId,currency:intent.currency}} });
  const source = wallet?.status === "ACTIVE" && wallet.userId === userId
    ? await tx.ledgerAccount.findFirst({where:{walletId:wallet.id,currency:intent.currency,kind:"WALLET_LIABILITY"}}) : null;
  if (!source || intent.amountMinor<=0n || await available(tx,source.id)<intent.amountMinor) {
    throw new AppError("CONFLICT","Your Wallet balance is too low or your Wallet is unavailable.",409);
  }
  // Separate each order's clearing balance so funds from a different order cannot cover its refund.
  const destination = await tx.ledgerAccount.create({data:{code:"shopping-wallet:"+intent.orderId,currency:intent.currency,kind:"CLEARING"}});
  const reference = "shopping-wallet:"+intent.orderId;
  const amountMinor = intent.amountMinor;
  const journal = await postJournal(tx,{reference,kind:"SHOPPING_WALLET_PAYMENT",currency:intent.currency,lines:[
    {accountId:source.id,direction:"DEBIT",amountMinor},
    {accountId:destination.id,direction:"CREDIT",amountMinor},
  ]});
  const now = new Date();
  await tx.paymentCapture.create({data:{paymentIntentId:intent.id,providerReference:reference,amountMinor,currency:intent.currency,status:"SUCCEEDED",processedAt:now}});
  await tx.paymentIntent.update({where:{id:intent.id},data:{provider:"BAZAARA_PAY",providerReference:reference,capturedMinor:amountMinor,status:"SUCCEEDED",succeededAt:now}});
  await tx.shoppingOrder.update({where:{id:intent.orderId},data:{paymentStatus:"PAID"}});
  if (intent.legacyPaymentId) await tx.payment.update({where:{id:intent.legacyPaymentId},data:{status:"CAPTURED",provider:"BAZAARA_PAY",providerReference:reference,ledgerTransactionId:journal.id}});
}

export async function returnCheckoutWalletFundsTx(tx: Prisma.TransactionClient, intent: PaymentIntent, refund: PaymentRefund, userId: string) {
  const payment = intent.legacyPaymentId ? await tx.payment.findUnique({where:{id:intent.legacyPaymentId},include:{ledgerTransaction:{include:{entries:{include:{account:{include:{wallet:true}}}}}}}}) : null;
  const capture = payment?.ledgerTransaction;
  const reference = "shopping-wallet:"+intent.orderId;
  const payer = capture?.entries.find(entry=>entry.direction==="DEBIT" && entry.amountMinor===intent.amountMinor);
  const clearing = capture?.entries.find(entry=>entry.direction==="CREDIT" && entry.amountMinor===intent.amountMinor);
  if (intent.provider!=="BAZAARA_PAY" || refund.currency!==intent.currency || refund.amountMinor<=0n ||
      intent.refundedMinor+refund.amountMinor>intent.capturedMinor || capture?.kind!=="SHOPPING_WALLET_PAYMENT" || capture.reference!==reference ||
      payer?.account.wallet?.userId!==userId || !clearing || clearing.account.code!==reference || capture.currency!==intent.currency ||
      await available(tx,clearing.accountId)<refund.amountMinor) {
    throw new AppError("CONFLICT","The captured Wallet payment could not be matched to this refund.",409);
  }
  const refundReference = "shopping-wallet-refund:"+refund.id;
  await postJournal(tx,{reference:refundReference,kind:"SHOPPING_WALLET_REFUND",currency:intent.currency,lines:[
    {accountId:clearing.accountId,direction:"DEBIT",amountMinor:refund.amountMinor},
    {accountId:payer.accountId,direction:"CREDIT",amountMinor:refund.amountMinor},
  ]});
  return refundReference;
}
