import Interface from "@/components/Interface";
import SceneLoader from "@/components/SceneLoader";

export default function Home() {
  return (
    <main className="h-[250vh]">
      <div className="sticky top-0 h-screen">
        <SceneLoader />
        <Interface />
      </div>
    </main>
  );
}
