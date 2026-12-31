import type { Design } from "../company/settings";
import { CouldntLoad, Paper } from "./Paper";
import { previewSample } from "./queries";
import { usePreview } from "./usePreview";

type Props = { design: Design; accentColor: string; logo: string | null };

/**
 * The sample invoice in the Company settings page's Documents panel: drawn by the same layout as a real
 * invoice, in the design and accent color as chosen, with the logo as chosen, before anything is saved
 * (B21, IN33). App.tsx hands it to the page, because company/ imports no other area. The layout only
 * needs to know whether there's a logo, so a new picture is shown without asking again.
 */
export function SamplePreview({ design, accentColor, logo }: Props) {
  const look = { design, accent_color: accentColor, logo: logo !== null };
  const { paper, failed, retry } = usePreview("sample", look, previewSample);
  if (paper) return <Paper pages={paper.pages} logo={logo} label="Sample invoice" />;
  return failed ? <CouldntLoad onRetry={retry} /> : null;
}
