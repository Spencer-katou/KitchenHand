import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="mb-4 text-lg font-semibold">找不到這個頁面</p>
      <Link href="/" className="btn-primary">回到首頁</Link>
    </div>
  );
}
