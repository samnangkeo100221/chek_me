import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    {
      error:
        'មុខងារបង្កើតគណនីដំបូងត្រូវបានបិទ។ មានតែគណនីម្ចាស់ (ចូលដោយ Gmail) ប៉ុណ្ណោះដែលអាចកំណត់ឈ្មោះ និងលេខសម្ងាត់ហាងបាន។',
    },
    { status: 410 }
  );
}
