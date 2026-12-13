import PageHeader from "@/components/PageHeader";
import MarketResearchWorkspace from "@/components/MarketResearchWorkspace";

export default function MarketResearchPage() {
  return (
    <>
      <PageHeader
        title="Market Research"
        subtitle="Search current financial news and announcements with source-backed summaries."
      />
      <MarketResearchWorkspace />
    </>
  );
}
