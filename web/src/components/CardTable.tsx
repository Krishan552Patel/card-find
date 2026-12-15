import GridPrice from "@/components/ui/GridPrice";
import Link from "next/link";
import CardClickOverlay from "./CardClickOverlay";
import { PitchDot } from "./Badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shadcn/table";
import type { Card } from "@/lib/types";

const headCell = "h-auto px-2 py-4 text-gray-500";
const bodyCell = "px-2 py-3";

export default function CardTable({ cards }: { cards: Card[] }) {
  if (cards.length === 0) {
    return (
      <div className="rounded-lg border border-border-default bg-panel py-16 text-center">
        <p className="text-lg font-semibold text-white">No cards found</p>
        <p className="mt-2 text-sm font-bold text-gray-400">Try adjusting your search or filters</p>
      </div>
    );
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border-default bg-panel">
      <Table className="min-w-[640px]">
        <TableHeader className="bg-table-head text-xs font-semibold text-gray-500 [&_tr]:border-b-2 [&_tr]:border-white/10">
          <TableRow className="hover:bg-transparent">
            <TableHead className={`${headCell} px-3 text-left`}>Name</TableHead>
            <TableHead className={`${headCell} text-left`}>Pitch</TableHead>
            <TableHead className={`${headCell} text-left`}>Type</TableHead>
            <TableHead className={`${headCell} text-center`}>Cost</TableHead>
            <TableHead className={`${headCell} text-center`}>Power</TableHead>
            <TableHead className={`${headCell} text-center`}>Defense</TableHead>
            <TableHead className={`${headCell} text-center`}>Health</TableHead>
            <TableHead className={`${headCell} text-right`}>Price</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="[&_tr]:border-white/10">
          {cards.map((card) => (
            <TableRow key={card.unique_id} className="hover:bg-white/[0.03]">
              <TableCell className="px-3 py-3">
                <Link
                  href={`/cards/${card.unique_id}`}
                  className="font-bold text-white transition-colors hover:text-tint-teal"
                >
                  {card.name}
                  <CardClickOverlay variant="inline" />
                </Link>
              </TableCell>
              <TableCell className={bodyCell}>
                <PitchDot pitch={card.pitch} />
              </TableCell>
              <TableCell className={`${bodyCell} max-w-[200px] truncate text-gray-400`}>
                {card.type_text}
              </TableCell>
              <TableCell className={`${bodyCell} text-center font-mono text-gray-300`}>
                {card.cost !== null && card.cost !== "" ? card.cost : "—"}
              </TableCell>
              <TableCell className={`${bodyCell} text-center font-mono text-gray-300`}>
                {card.power !== null && card.power !== "" ? card.power : "—"}
              </TableCell>
              <TableCell className={`${bodyCell} text-center font-mono text-gray-300`}>
                {card.defense !== null && card.defense !== "" ? card.defense : "—"}
              </TableCell>
              <TableCell className={`${bodyCell} text-center font-mono text-gray-300`}>
                {card.health !== null && card.health !== "" ? card.health : "—"}
              </TableCell>
              <TableCell className={`${bodyCell} text-right`}>
                <GridPrice price={card.lowest_price} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
