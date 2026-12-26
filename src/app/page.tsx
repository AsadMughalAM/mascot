import Interface from "@/components/Interface";
import SceneLoader from "@/components/SceneLoader";

export default function Home() {
  return (
    <main className="h-[250vh]">
      {/* dvh, not vh: on phones vh includes the part behind the address bar. */}
      <div className="sticky top-0 h-dvh">
        <SceneLoader />
        <Interface />
      </div>
    </main>
  );
}
