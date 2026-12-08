import { useEffect, useState } from 'react';
import { SkeletonRows } from '../../components/Skeleton';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AllergyBox } from '../../components/AllergyBox';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { FormError, inputClass } from '../../components/Field';
import { api, errorMessage } from '../../lib/api';
import type { Student } from '../../lib/types';

/** Debounced student search; also used to pick a student for a new visit. */
export function useStudentSearch(q: string) {
  const [debounced, setDebounced] = useState(q.trim());
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const query = useQuery({
    queryKey: ['students', 'search', debounced],
    queryFn: () => api<{ students: Student[] }>(`/api/students?q=${encodeURIComponent(debounced)}`),
    placeholderData: keepPreviousData,
  });
  return { ...query, term: debounced };
}

export function StudentRow({ s }: { s: Student }) {
  return (
    <>
      <div className="min-w-0">
        <b className="block break-words">
          {s.firstName} {s.lastName}
        </b>
        <span className="text-sm text-muted">
          {s.studentNumber} · {s.program} {s.yearLevel}
        </span>
      </div>
      <AllergyBox allergies={s.allergies} variant="chip" />
    </>
  );
}

export default function Students() {
  const [q, setQ] = useState('');
  const { data, error, term } = useStudentSearch(q);

  return (
    <>
      <div className="mt-7 mb-5.5 flex items-center justify-between gap-4">
        <h1 className="text-[30px] font-bold sm:text-[40px] tracking-tight">Students</h1>
        <Link to="/students/new" className="press inline-flex items-center gap-2 rounded-full border border-maroon bg-maroon px-5 py-3 font-semibold text-maroon-ink hover:bg-maroon-deep">
          <Plus aria-hidden="true" size={18} strokeWidth={2.25} /> Add student
        </Link>
      </div>
      <Card>
        <input
          type="search"
          enterKeyHint="search"
          aria-label="Search students"
          placeholder="Name or student number"
          className={`${inputClass} mb-5 text-base`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        <h2 className="mb-2 text-[17px] font-bold">{term ? `Results for “${term}”` : 'Recently updated'}</h2>
        {error && <FormError message={errorMessage(error)} />}
        {!data && !error && <SkeletonRows label="Loading students" />}
        {data && data.students.length === 0 && <EmptyState>{term ? `No students match “${term}”.` : 'No students yet.'}</EmptyState>}
        <ul>
          {data?.students.map((s) => (
            <li key={s._id} className="border-t border-line first:border-0">
              <Link to={`/students/${s._id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-2 py-3 transition-colors duration-150 hover:bg-cream">
                <StudentRow s={s} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
