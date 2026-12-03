import {Prisma} from "@bazaara/db";
import {postJournal} from "@bazaara/ledger";
import {AppError} from "../errors.js";
export async function walletAccount(tx: Prisma.TransactionClient, ownerKey: string, currency: string, userId?: string) {
  const wallet = await tx.wallet.upsert({ where: { ownerKey_currency: { ownerKey, currency } }, update: {}, create: { ownerKey, currency, userId } });
  if (wallet.status !== "ACTIVE") throw new AppError("CONFLICT", "Wallet is not active", 409);
  const code = `wallet:${wallet.id}:${currency}`;
  const account = await tx.ledgerAccount.upsert({ where: { code }, update: {}, create: { walletId: wallet.id, code, currency, kind: "WALLET_LIABILITY" } });
  return { wallet, account };
}
export async function ledgerBalance(tx: Prisma.TransactionClient, accountId: string) {
  const grouped = await tx.ledgerEntry.groupBy({ by: ["direction"], where: { accountId }, _sum: { amountMinor: true } });
  return grouped.reduce((sum, row) => sum + (row.direction === "CREDIT" ? 1n : -1n) * (row._sum.amountMinor ?? 0n), 0n);
}
export async function transferWallet(tx:Prisma.TransactionClient,input:{reference:string;kind:string;amountMinor:bigint;currency:string;sourceOwner:string;destinationOwner:string;sourceUserId?:string;destinationUserId?:string;description:string}){
 const source=await walletAccount(tx,input.sourceOwner,input.currency,input.sourceUserId);
 await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${source.wallet.id} FOR UPDATE`;
 if(input.amountMinor<=0n||await ledgerBalance(tx,source.account.id)<input.amountMinor)throw new AppError('CONFLICT','Insufficient available Wallet funds.',409);
 const destination=await walletAccount(tx,input.destinationOwner,input.currency,input.destinationUserId);
 return postJournal(tx,{reference:input.reference,kind:input.kind,currency:input.currency,description:input.description,lines:[{accountId:source.account.id,direction:'DEBIT',amountMinor:input.amountMinor},{accountId:destination.account.id,direction:'CREDIT',amountMinor:input.amountMinor}]});
}
