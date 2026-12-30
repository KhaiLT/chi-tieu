# Money I owe (2026-12-30)

User: "thêm cho tôi cả phần nợ đi ví dụ tôi nợ chưa trả". Decisions (AskUserQuestion): both kinds; unpaid amounts I owe are subtracted from "Tiền khả dụng".

## Design
- CongNo rows with new `loai` values (server stores loai as text, no Apps Script change):
  - `tra_ho` someone paid for me: also a GiaoDich row (my spending, nguon "<người> trả hộ"); debt.nhom_bill holds that tx id so deleting removes both.
  - `di_vay` borrowed money: not spending; balance of `nguon` rises at creation.
- Repaying (markPaid) subtracts from `nguon` balance from the repay date on (ngay_tra is date-only on the Sheet).
- Every existing "owed to me" calculation filters out these kinds: monthStats, monthReport, dailyBudget, cardStatus, debtorGroups, balances.
- availableCash subtracts unpaid money I owe ("− đang nợ").
- UI: add-sheet tab "Tôi nợ" (Trả hộ | Vay tiền); Nợ screen gets a "Tôi đang nợ" section with "Tôi đã trả" actions.

## Todo
- [x] calc + actions + tests
- [x] owe form, debts screen, cash breakdown
- [x] e2e flow, README, sw VERSION (v15)

## Review follow-up
- [x] Only accounts (no credit cards) as source; accounts with a balance first
- [x] Repay time stored with hours for my debts (ngay_tra column is text, keeps it); fixes same-day balance re-entry
- [x] TongHop: two tables (owed to me / I owe); needs Apps Script redeploy + rerun setup() on existing Sheets
- [x] Linked "trả hộ" expense: edit syncs amount/date to the debt, source locked, delete removes the unpaid debt
- [x] Quick cards skip "trả hộ" rows; overview empty state ignores my debts; kind switch keeps group and focus; typed name accepted
