import type { ChangeSummary } from '../changeSummary';

export function ChangeLimits({ findings, packages, user }: ChangeSummary) {
  return (
    <details className="scan-changes__limits">
      <summary>Достоверность и ограничения</summary>
      <div>
        {findings ? (
          <>
            <p>
              Для CVE совпадают платформа, профиль, методика и релиз базы; охват ОС и Node.js подтверждён.
              Сопоставление — по CVE, экосистеме и имени пакета.
            </p>
            <p>
              На диаграмме все строки с CVE, в том числе из неоднозначных групп ({findings.ambiguous}). Такие
              группы исключены из списков изменений. Записи без CVE не учтены: A —{` `}
              {findings.excluded[0]}, B — {findings.excluded[1]}.
            </p>
            <p>
              В приоритете новые HIGH/CRITICAL и рост сохранённой оценки до HIGH/CRITICAL при сопоставимых
              источниках. Изменения до HIGH/CRITICAL, не включённые в приоритетный список из-за неизвестной
              исходной опасности или несопоставимых источников: {findings.unrankedIncreases}.
            </p>
          </>
        ) : null}
        {packages ? (
          <p>
            В SBOM сравниваются версии по экосистеме и имени пакета. Неоднозначных групп:{` `}
            {packages.ambiguous}; они включены в итоги строк, но исключены из списка изменений. Направление
            обновления и его влияние на CVE по строкам SBOM не определяются.
          </p>
        ) : null}
        {user.visible && !user.comparable ? <p>USER: {user.reason}</p> : null}
        <p>
          Выводы ограничены охватом двух сохранённых отчётов. Свойства контейнера при запуске могут
          отличаться.
        </p>
      </div>
    </details>
  );
}
