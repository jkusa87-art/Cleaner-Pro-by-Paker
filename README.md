# Cleaner Pro by Paker

[English](README.en.md)

Czyści i przyspiesza Windows. Odpowiednik CCleanera + debloatera w jednej aplikacji (Electron).

## Funkcje
- **Czyszczenie**: pliki tymczasowe, kosz, miniatury, cache Windows Update, zrzuty awarii, cache DirectX, cache przeglądarek (Chrome, Edge, Brave, Vivaldi, Opera, Firefox), Discord, Teams, Spotify, Steam; opcjonalnie historia Chromium oraz ciasteczka i formularze Firefox (zakładki i historia Firefox są zachowywane).
- **Rejestr**: martwe wpisy odinstalowania, App Paths, współdzielone DLL, MUI Cache, autostart i foldery instalatora wskazujące na nieistniejące pliki. Przed naprawą automatyczna kopia `.reg` i przywracanie jednym kliknięciem.
- **Programy**: lista, odinstalowanie (zwykłe/ciche), usunięcie uszkodzonego wpisu.
- **Autostart**: rejestr, foldery Autostart i zaplanowane zadania – wyłącz/włącz/usuń.
- **Przeglądarki**: lista dodatków, usuwanie (Chromium przez zasadę blokady, Firefox przez usunięcie .xpi).
- **Blokada reklam**: lista domen w pliku hosts (cały system) + AdGuard AdBlocker instalowany zasadą przeglądarki (Chrome, Edge, Firefox).
- **Powiadomienia i prywatność**: ~20 odwracalnych ustawień (toasty, reklamy w Start, telemetria, Copilot, Bing w wyszukiwarce, widżety, klasyczne menu Win11…).
- **Ikona i animacja**: czarodziejka z miotłą (`build/icon.ico`, `renderer/img/witch-anim.webp`); animuje się podczas skanowania i czyszczenia.
- **Debloat aplikacji**: usuwanie preinstalowanych aplikacji (Sklep, Kalkulator, Zdjęcia itp. są chronione).

## Uruchomienie / budowanie
```
npm install
npm start        # tryb deweloperski (samo poprosi o administratora)
npm test         # testy logiki
npm run dist     # instalator NSIS w dist/ (na Windows)
```
Tag `vX.Y.Z` uruchamia workflow GitHub Actions, który buduje instalator i dodaje go do wydania.

## Bezpieczeństwo
- Usuwane są wyłącznie ścieżki z wbudowanej listy; korzenie dysków i foldery systemowe są zablokowane, dowiązania symboliczne nie są śledzone.
- Rejestr: tylko skanowane gałęzie (biała lista), zawsze z kopią zapasową.
- Ustawienia prywatności zapamiętują oryginalne wartości i da się je cofnąć.
- Dane programu: `%APPDATA%\CleanerPro`.

### Bezpieczeństwo czyszczenia (od 1.2.5)

- Czyszczenie plików działa tylko w zweryfikowanych lokalnych katalogach Windows. Niestandardowa zmienna TEMP nie jest używana; czyszczony jest standardowy AppData/Local/Temp. Ścieżki sieciowe, dowiązania, punkty przekierowania i pliki z wieloma dowiązaniami są pomijane.
- Program weryfikuje tożsamość plików i katalogów przed usunięciem; nie usuwa całych drzew katalogów. Zamknij przeglądarki i aplikacje oraz zapisz i zsynchronizuj dokumenty przed czyszczeniem. Weryfikacja ścieżek ogranicza ryzyko, ale nie jest atomową blokadą przed innym aktywnie zmieniającym pliki procesem.

## Pilotaż Asystenta Paker (gałąź testowa)
- Lokalny doradca tekstowy w 14 językach, zgodny z aktualnym motywem. Skanuje 21 stałych kategorii istniejącym skanerem odczytowym; DNS nie ma mierzalnego rozmiaru. Wyniki porządkuje według reguł: zachowaj, sprawdź ręcznie, pamięć podręczna. Brak danych i zero obserwacji nie są potwierdzeniem bezpieczeństwa.
- Nie wykonuje czyszczenia, nie zmienia zaznaczeń, nie wywołuje rejestru, deinstalatora, autostartu ani sieci. Nie udaje antywirusa, nie wysyła nazw ani ścieżek plików. Zachowuje oddzielne potwierdzenie istniejącego mechanizmu czyszczenia. Nie zmieniono wersji ani instalatora.
- Nie jest jeszcze modelem AI, nie ma mowy ani transportu między aplikacjami. Przyszłe przekazanie obserwacji do Security/System Repair dopiero po wiarygodnym wykryciu właściwych sygnałów i zgodzie; sam rozmiar cache nie jest dowodem infekcji ani awarii.

### Paker Connect – pierwsza rzeczywista obserwacja
Po analizie asystent odczytuje miejsce na zweryfikowanym woluminie Windows (statfs, dostępne bloki, bez domyślnego C:). Próg produktu: najwyżej 5 GiB **lub** 5% dostępnego miejsca. To sygnał do sprawdzenia, nie awaria, infekcja ani pełna diagnoza. Brak danych nie jest stanem prawidłowym. Kandydat zamkniętego kontraktu Cleaner → System Repair ma jedynie trasę, czas i liczbę 1; pozostaje w procesie głównym i jest odrzucany po obliczeniu lokalnego statusu. 14 języków. Brak wysyłki, zgody, otwierania aplikacji i automatycznych działań. Transport oraz uwierzytelnienie będą osobnym etapem.

### Odpowiedzi głosowe 0.1.1
Wspólny adapter `renderer/assistant-speech.js` z centralnego commitu 18cc9a44d1293582798e12573bbccf2dd547acf3. Odczyt instrukcji na kliknięcie, odczyt wyłącznie określonego podsumowania po dobrowolnym włączeniu odpowiedzi głosowych w panelu. Brak mikrofonu, automatycznej zmiany ustawień, przekazywania nazw plików lub wyników do sieci. Tylko lokalny głos zgłoszony przez platformę; bez głosu pozostaje tekst. Zamknięcie panelu/utrata fokusu/przejście w tło zatrzymuje odczyt; późne wyniki nie uruchamiają głosu. 14 języków nowych komunikatów, rzeczywiste głosy zależą od systemu. Testy z atrapami; Electron 33 i rzeczywisty TTS Windows wymagają ręcznego odbioru. Brak zmian instalatora, podpisu i wersji.

### Paker SDK – profil wyglądu (pilot 0.1.0)
W istniejącej zębatce ustawień pojawia się sekcja Profil wyglądu. Można wyświetlić i ręcznie skopiować profil JSON, wkleić go w innym programie obsługującym SDK, zobaczyć podgląd języka i motywu oraz świadomie zastosować i odświeżyć widok. Wszystkie 14 języków. Brak automatycznej synchronizacji, zgód, mikrofonu, danych prywatnych lub dostępu do plików. Dotychczasowe klucze paker-lang i paker-theme pozostają źródłem prawdy. Import nie zapisuje danych przed akceptacją, w przypadku częściowego zapisu próbuje przywrócić poprzedni stan. Kod z centralnego commitu cc1ac39b8bf82c98b158e7f50b7a90935b931cbd. Nie zmieniono wersji, instalatora ani aktualizacji. Test całej aplikacji Electron na urządzeniu przed wydaniem.

### 1.2.6 – przygotowanie wydania SDK
Profil wyglądu jest zapisywany bez automatycznego odświeżenia dzięki wspólnemu adapterowi Deferred Profile Host, aby nie przerywać skanowania lub czyszczenia. Język i motyw zastosują się po ponownym otwarciu programu. Nie zmieniono mechanizmu usuwania danych ani uprawnień instalatora w tym etapie. Testy automatyczne i budowa instalatora w CI; rzeczywisty odbiór TTS i aplikacji na fizycznym Windows nie został przeprowadzony.
