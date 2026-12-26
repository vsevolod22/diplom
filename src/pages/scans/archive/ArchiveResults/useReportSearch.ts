import { useState, type ChangeEvent } from 'react';

export function useReportSearch(initialPosition: number) {
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState(initialPosition);

  function resetPosition() {
    setPosition(initialPosition);
  }

  function onSearch(event: ChangeEvent<HTMLInputElement>) {
    setSearch(event.target.value);
    resetPosition();
  }

  return { search, query: search.trim().toLowerCase(), onSearch, position, setPosition, resetPosition };
}
