// Local fixture only. Provide the process tree and lock file that the Linux
// observer expects, display a canned screen and record bytes without executing.
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <termios.h>
#include <unistd.h>

static void check(int ok) { if (!ok) _exit(1); }

int main(int argc, char **argv) {
    check(argc >= 2);
    if (strcmp(argv[1], "acp") == 0) {
        check(argc == 5);
        int lock = open(getenv("LOCK_PATH"), O_WRONLY | O_CREAT | O_TRUNC, 0600);
        check(lock >= 0 && dprintf(lock, "%d\n", getpid()) > 0);
        if (!strcmp(argv[3], "two-locks"))
            check(open(getenv("EXTRA_LOCK"), O_RDONLY | O_CREAT, 0600) >= 0);
        check(close(open(argv[4], O_WRONLY | O_CREAT, 0600)) == 0);
        for (;;) pause();
    }
    struct termios mode;
    check(tcgetattr(STDIN_FILENO, &mode) == 0);
    cfmakeraw(&mode);
    check(tcsetattr(STDIN_FILENO, TCSANOW, &mode) == 0);
    int count = !strcmp(argv[1], "two-writers") ? 2 : 1;
    for (int i = 0; i < count; ++i) {
        pid_t child = fork();
        check(child >= 0);
        if (!child) {
            const char *arg = !strcmp(argv[1], "shared") ? "--process-model=daemon" : "--process-model=in-process";
            execl(argv[0], argv[0], "acp", arg, argv[1], i ? "second" : "ready", (char *)NULL);
            _exit(1);
        }
    }
    int screen = open("menu", O_RDONLY);
    int keys = open("bytes", O_WRONLY | O_CREAT | O_APPEND, 0600);
    check(screen >= 0 && keys >= 0);
    char data[4096];
    ssize_t n;
    while ((n = read(screen, data, sizeof data)) > 0)
        check(write(STDOUT_FILENO, data, n) == n);
    while ((n = read(STDIN_FILENO, data, sizeof data)) > 0)
        check(write(keys, data, n) == n);
    return 0;
}
