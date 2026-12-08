import type { ComplaintCategory } from '../visits/constants.js';

/** [quantity, received days ago, expires in days (negative = already expired)] */
type SeedBatch = [number, number, number];
type SeedMedicine = { key: string; name: string; strength: string; form: string; unit: string; lowStockThreshold: number; batches: SeedBatch[] };

// Generic names only. Batches are sized so the demo shows every alert: the unmapped medicines
// (never dispensed by the seed) are set up as low-stock, expiring-soon or expired on purpose.
export const SEED_MEDICINES: SeedMedicine[] = [
  { key: 'paracetamol', name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 40, batches: [[200, 180, -30], [400, 100, 420]] },
  { key: 'ibuprofen', name: 'Ibuprofen', strength: '400 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 30, batches: [[200, 175, 300]] },
  { key: 'mefenamic', name: 'Mefenamic acid', strength: '500 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 30, batches: [[150, 170, 200], [100, 40, 500]] },
  { key: 'butylscopolamine', name: 'Butylscopolamine', strength: '10 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 20, batches: [[150, 170, 260]] },
  { key: 'loperamide', name: 'Loperamide', strength: '2 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 15, batches: [[60, 160, 340]] },
  { key: 'antacid', name: 'Aluminum hydroxide + magnesium hydroxide', strength: '200 mg/100 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 20, batches: [[150, 165, 380]] },
  { key: 'omeprazole', name: 'Omeprazole', strength: '20 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 10, batches: [[8, 90, 400]] },
  { key: 'cetirizine', name: 'Cetirizine', strength: '10 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 15, batches: [[100, 150, 450]] },
  { key: 'loratadine', name: 'Loratadine', strength: '10 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 15, batches: [[40, 200, 12], [60, 30, 540]] },
  { key: 'diphenhydramine', name: 'Diphenhydramine', strength: '25 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 10, batches: [[5, 120, 300]] },
  { key: 'decongestant', name: 'Phenylephrine + chlorphenamine + paracetamol', strength: '10 mg/2 mg/500 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 30, batches: [[250, 170, 330]] },
  { key: 'carbocisteine', name: 'Carbocisteine', strength: '500 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 20, batches: [[150, 165, 410]] },
  { key: 'ambroxol', name: 'Ambroxol', strength: '30 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 20, batches: [[120, 160, 360]] },
  { key: 'meclizine', name: 'Meclizine', strength: '25 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 15, batches: [[120, 170, 280]] },
  { key: 'ors', name: 'Oral rehydration salts', strength: '20.5 g', form: 'sachet', unit: 'sachet', lowStockThreshold: 15, batches: [[80, 150, 600]] },
  { key: 'salbutamol', name: 'Salbutamol', strength: '2.5 mg', form: 'nebule', unit: 'nebule', lowStockThreshold: 5, batches: [[12, 300, 25]] },
  { key: 'povidone', name: 'Povidone-iodine', strength: '10%', form: 'solution', unit: 'mL', lowStockThreshold: 100, batches: [[1000, 170, 500]] },
  { key: 'mupirocin', name: 'Mupirocin', strength: '2%', form: 'ointment', unit: 'tube', lowStockThreshold: 3, batches: [[40, 160, 420]] },
  { key: 'peroxide', name: 'Hydrogen peroxide', strength: '3%', form: 'solution', unit: 'bottle', lowStockThreshold: 2, batches: [[6, 400, -10], [10, 60, 700]] },
];

/** What a nurse would reach for, per complaint; [medicine key, min quantity, max quantity]. */
export const COMPLAINT_MEDICINES: Partial<Record<ComplaintCategory, [string, number, number][]>> = {
  headache: [['paracetamol', 1, 2], ['ibuprofen', 1, 1]],
  fever: [['paracetamol', 1, 2]],
  dysmenorrhea: [['mefenamic', 1, 2], ['butylscopolamine', 1, 1]],
  stomach_ache: [['antacid', 1, 2], ['butylscopolamine', 1, 1], ['loperamide', 1, 2], ['ors', 1, 2]],
  cough_colds: [['carbocisteine', 1, 2], ['ambroxol', 1, 2], ['decongestant', 1, 2]],
  injury_wound: [['povidone', 5, 15], ['mupirocin', 1, 1]],
  dizziness: [['meclizine', 1, 1]],
  other: [['cetirizine', 1, 1]],
};
