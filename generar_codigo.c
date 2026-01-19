// Pequeño programa en C para generar los códigos de acceso
// Basado en las mismas reglas usadas por la app Angular
// Uso:
//   Compilar:   gcc -O2 -o generar_codigo generar_codigo.c
//   Ejecutar:   ./generar_codigo            (usa la fecha local)
//               ./generar_codigo 2025 10 11 (usa AAAA MM DD)

#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <stdint.h>

static int fib(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; ++i) {
        int t = a;
        a = b;
        b = t + b;
    }
    return a; // fib(0)=0, fib(1)=1
}

static int triangular(int n) {
    return n * (n + 1) / 2;
}

static int sum_digits(long long n) {
    if (n < 0) n = -n;
    int s = 0;
    while (n > 0) {
        s += (int)(n % 10);
        n /= 10;
    }
    return s;
}

static int digital_root(long long n) {
    int r = sum_digits(n);
    while (r > 9) r = sum_digits(r);
    return r;
}

static int compute_day_of_year(int year, int month, int day) {
    // Cálculo aritmético independiente de zona horaria
    int leap = (year % 4 == 0) && (year % 100 != 0 || year % 400 == 0);
    int md[12] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (leap) md[1] = 29;
    int sum = 0;
    for (int i = 0; i < month - 1; ++i) sum += md[i];
    return sum + day; // 1..366
}

static uint32_t obfuscate_code(long long c, int y, int m, int d) {
    uint32_t ymd = (uint32_t)(y * 10000 + m * 100 + d);
    uint32_t k1 = (ymd % 7919u) + 37u;
    uint32_t k2 = (ymd % 104729u) + 17u;
    uint32_t t1 = ((uint32_t)c) ^ k1;
    uint32_t t2 = t1 * 2654435761u; // wrap 32-bit
    uint32_t t3 = (t2 + k2) % 900000u + 100000u; // 6-digit
    return t3;
}

int main(int argc, char** argv) {
    int y, m, d;
    if (argc == 1) {
        // Preguntar fecha; ENTER para usar la fecha local
        char buf[128];
        printf("Fecha AAAA MM DD (ENTER=HOY): ");
        fflush(stdout);
        if (fgets(buf, sizeof buf, stdin) && buf[0] != '\n' && buf[0] != '\0') {
            if (sscanf(buf, "%d %d %d", &y, &m, &d) != 3 || y <= 0 || m < 1 || m > 12 || d < 1 || d > 31) {
                fprintf(stderr, "Fecha inválida. Formato: AAAA MM DD\n");
                return 1;
            }
        } else {
            time_t now = time(NULL);
            struct tm* lt = localtime(&now);
            if (!lt) {
                fprintf(stderr, "No se pudo obtener la fecha local.\n");
                return 1;
            }
            y = lt->tm_year + 1900;
            m = lt->tm_mon + 1;
            d = lt->tm_mday;
        }
    } else if (argc == 4) {
        y = atoi(argv[1]);
        m = atoi(argv[2]);
        d = atoi(argv[3]);
        if (y <= 0 || m < 1 || m > 12 || d < 1 || d > 31) {
            fprintf(stderr, "Fecha inválida. Uso: %s [AAAA MM DD]\n", argv[0]);
            return 1;
        }
    } else {
        fprintf(stderr, "Uso: %s            (fecha local)\n", argv[0]);
        fprintf(stderr, "     %s AAAA MM DD (fecha específica)\n", argv[0]);
        return 1;
    }

    long long ymd = (long long)y * 10000 + (long long)m * 100 + (long long)d;
    int code1 = y + m + d;
    int code2 = (y % 100) * 100 + m + d;
    int doy   = compute_day_of_year(y, m, d);
    int code4 = (int)(ymd % 997);
    int code5 = digital_root(ymd);
    int code6 = triangular(d) + fib(m);
    long long ymdFull = (long long)y * 10000 + (long long)m * 100 + (long long)d;   // YYYYMMDD
    int ymdShort = (y % 100) * 10000 + m * 100 + d;                                  // YYMMDD

    long long codes[8];
    int n = 0;
    // Ensamblar en el mismo orden que la app
    codes[n++] = code1;
    codes[n++] = code2;
    codes[n++] = doy;
    codes[n++] = code4;
    codes[n++] = code5;
    codes[n++] = code6;
    codes[n++] = ymdFull;
    codes[n++] = ymdShort;

    // Obfuscar y deduplicar
    uint32_t out[8];
    int u = 0;
    for (int i = 0; i < n; ++i) {
        uint32_t v = obfuscate_code(codes[i], y, m, d);
        int found = 0;
        for (int j = 0; j < u; ++j) if (out[j] == v) { found = 1; break; }
        if (!found) out[u++] = v;
    }

    for (int i = 0; i < u; ++i) {
        printf("%u\n", out[i]);
    }

    return 0;
}
