import PageHeader from "@/components/PageHeader";
import TradeApprovalWorkspace from "@/components/TradeApprovalWorkspace";

export default function TradeApprovalsPage() {
  return (
    <>
      <PageHeader
        title="Trade Approval Center"
        subtitle="Record, review, approve or reject hypothetical paper-trade proposals."
      />
      <div className="notice trade-approval-warning">
        Approving a proposal only records your decision. It does not create a virtual trade or send an order to a broker.
      </div>
      <TradeApprovalWorkspace />
    </>
  );
}
