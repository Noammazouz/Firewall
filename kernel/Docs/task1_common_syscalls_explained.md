# All System Calls in `strace ls /tmp`

This covers all **32 unique system calls** found in `task1_strace_output.txt` (138 total call
instances). For each one: an actual example line from the trace, its arguments, its return
value, and its purpose. Ordered roughly by frequency (most calls first).

---

## 1. `mmap` — 27 calls
```
mmap(NULL, 61995, PROT_READ, MAP_PRIVATE, 3, 0) = 0x7e729634d000
```
- **Arguments:** `NULL` (let the kernel pick the address), length (`61995` bytes), protection (`PROT_READ`), mapping type (`MAP_PRIVATE` = copy-on-write), file descriptor (`3`), offset (`0`).
- **Return value:** the address of the new mapping (`0x7e729634d000`).
- **Purpose:** Maps a file or anonymous memory directly into the process's virtual address space. Used repeatedly here by the dynamic linker to load each shared library's code/data segments.

## 2. `read` — 14 calls
```
read(3, "\177ELF\2\1\1\0\0\0\0\0\0\0\0\0\3\0>\0\1\0\0\0\0\0\0\0\0\0\0\0"..., 832) = 832
```
- **Arguments:** file descriptor (`3`), a buffer, max bytes to read (`832`).
- **Return value:** `832` — actual bytes read (`0` would mean EOF).
- **Purpose:** Reads raw bytes from an open file descriptor — here, reading a library's ELF header.

## 3. `openat` — 11 calls
```
openat(AT_FDCWD, "/etc/ld.so.cache", O_RDONLY|O_CLOEXEC) = 3
```
- **Arguments:** `AT_FDCWD` (resolve relative to cwd), path, flags (`O_RDONLY`, `O_CLOEXEC`).
- **Return value:** `3` — new file descriptor.
- **Purpose:** Opens a file/directory, returning an fd for later `read`/`fstat`/`close`. Mostly opening shared libraries here.

## 4. `close` — 10 calls
```
close(3) = 0
```
- **Arguments:** the file descriptor to close (`3`).
- **Return value:** `0` on success.
- **Purpose:** Releases a file descriptor and its kernel resources once no longer needed.

## 5. `fstat` — 9 calls
```
fstat(3, {st_mode=S_IFREG|0644, st_size=61995, ...}) = 0
```
- **Arguments:** file descriptor (`3`), buffer for metadata.
- **Return value:** `0`; buffer filled with file type, permissions, size, etc.
- **Purpose:** Gets metadata about an already-open file (e.g. its size, before `mmap`-ing it).

## 6. `rt_sigaction` — 9 calls
```
rt_sigaction(SIGPIPE, NULL, {sa_handler=SIG_DFL, sa_mask=[], sa_flags=0}, 8) = 0
```
- **Arguments:** signal number (`SIGPIPE`), new handler (`NULL` = just query), buffer for the old handler, size of `sigset_t` (`8`).
- **Return value:** `0` on success.
- **Purpose:** Installs or queries the handler for a signal (e.g. how the process reacts to `SIGSEGV`, `SIGPIPE`). The "rt_" prefix marks the modern, real-time-signal-aware version of the older `signal()`/`sigaction()` call.

## 7. `mprotect` — 8 calls
```
mprotect(0x7e729600e000, 16384, PROT_READ) = 0
```
- **Arguments:** start address, length (`16384`), new protection flags (`PROT_READ`).
- **Return value:** `0` on success.
- **Purpose:** Changes access permissions on an existing memory mapping. After the linker maps a library writable to apply relocations, it locks the pages back to read-only.

## 8. `statx` — 6 calls
```
statx(AT_FDCWD, "/usr/share/coreutils/locales/ls", AT_STATX_SYNC_AS_STAT, STATX_ALL, {stx_mask=STATX_ALL|STATX_MNT_ID, ..., stx_mode=S_IFDIR|0755, stx_size=4096, ...}) = 0
```
- **Arguments:** directory fd context (`AT_FDCWD`), path, sync flags, mask of fields wanted (`STATX_ALL`), output buffer.
- **Return value:** `0`; buffer filled with extended file metadata.
- **Purpose:** A newer, more extensible replacement for `stat`/`fstat` that can report extra fields (like mount ID, birth time). Used here to check locale files and `/tmp` itself.

## 9. `ioctl` — 6 calls
```
ioctl(1, TCGETS2, {c_iflag=ICRNL|IXON|IUTF8, ...}) = 0
```
- **Arguments:** file descriptor (`1` = stdout), device-specific request code (`TCGETS2`, `TIOCGWINSZ`), a request-specific data structure.
- **Return value:** `0`; structure filled with terminal settings or window size.
- **Purpose:** Catch-all for device-specific operations outside plain read/write. Here `ls` queries terminal attributes and window size to decide on colorized, column-formatted output.

## 10. `brk` — 5 calls
```
brk(0x55bbe48a4000) = 0x55bbe48a4000
```
- **Arguments:** requested new address for the end of the data segment ("program break").
- **Return value:** the resulting break address.
- **Purpose:** Grows/shrinks the heap — the low-level mechanism behind small `malloc()` allocations.

## 11. `fcntl` — 3 calls
```
fcntl(0, F_GETFD) = 0
```
- **Arguments:** file descriptor (`0` = stdin), command (`F_GETFD` = get file descriptor flags).
- **Return value:** `0` — the current flags value (no `FD_CLOEXEC` set).
- **Purpose:** Performs miscellaneous control operations on an open file descriptor (get/set flags, locks, duplicate fds, etc.) — here just checking stdin/stdout/stderr's close-on-exec flag.

## 12. `sigaltstack` — 3 calls
```
sigaltstack(NULL, {ss_sp=NULL, ss_flags=SS_DISABLE, ss_size=0}) = 0
```
- **Arguments:** new alternate signal stack to install (`NULL` = don't change), buffer to receive the old one.
- **Return value:** `0` on success.
- **Purpose:** Defines a separate stack for signal handlers to run on — important so a handler can still run even if the normal stack has overflowed (e.g. for `SIGSEGV`).

## 13. `access` — 2 calls
```
access("/etc/ld.so.preload", R_OK) = -1 ENOENT (No such file or directory)
```
- **Arguments:** path, mode to check (`R_OK` = readable).
- **Return value:** `-1` with `errno = ENOENT` (file doesn't exist).
- **Purpose:** Checks file existence/permissions **without opening it**. Here, the dynamic linker is checking for an optional preload config; its absence is normal, not an error.

## 14. `pread64` — 2 calls
```
pread64(3, "\6\0\0\0\4\0\0\0@\0\0\0\0\0\0\0@\0\0\0\0\0\0\0@\0\0\0\0\0\0\0"..., 840, 64) = 840
```
- **Arguments:** file descriptor (`3`), buffer, byte count (`840`), and an explicit offset (`64`).
- **Return value:** `840` — bytes read.
- **Purpose:** Like `read`, but reads from a given offset without moving (or needing) the file's current position — lets the linker read ELF program headers directly without a separate `lseek`.

## 15. `prlimit64` — 2 calls
```
prlimit64(0, RLIMIT_STACK, NULL, {rlim_cur=8192*1024, rlim_max=RLIM64_INFINITY}) = 0
```
- **Arguments:** PID (`0` = self), resource (`RLIMIT_STACK`), new limit to set (`NULL` = don't change), buffer for the old limit.
- **Return value:** `0`; buffer filled with current soft/hard limits.
- **Purpose:** Gets or sets a resource limit for a process — here, querying the maximum stack size.

## 16. `munmap` — 2 calls
```
munmap(0x7e729635d000, 61995) = 0
```
- **Arguments:** address of a mapping, its length.
- **Return value:** `0` on success.
- **Purpose:** Unmaps a region of memory previously created with `mmap`, releasing it back to the kernel. Here it's discarding the temporary mapping of `/etc/ld.so.cache` once it's no longer needed.

## 17. `statfs` — 2 calls
```
statfs("/sys/fs/selinux", 0x7fffcd801360) = -1 ENOENT (No such file or directory)
```
- **Arguments:** path, buffer for filesystem statistics.
- **Return value:** `-1`, `ENOENT` — the path doesn't exist.
- **Purpose:** Retrieves information about a whole filesystem (type, block size, free space). Here `ls` is checking whether SELinux is mounted/enabled; it isn't.

## 18. `lseek` — 2 calls
```
lseek(3, 0, SEEK_CUR) = 4741
```
- **Arguments:** file descriptor (`3`), offset (`0`), whence (`SEEK_CUR` = relative to current position).
- **Return value:** `4741` — the resulting absolute file position.
- **Purpose:** Moves (or, with offset `0`/`SEEK_CUR`, just queries) a file descriptor's read/write position. Here it's used to find and then reset the position while scanning `/proc/self/maps`.

## 19. `getdents64` — 2 calls
```
getdents64(3, 0x55bbe48b7070 /* 21 entries */, 32768) = 1304
```
- **Arguments:** open directory fd (`3`), buffer, buffer size (`32768`).
- **Return value:** `1304` — bytes written into the buffer, containing 21 entries.
- **Purpose:** Reads directory entries (filenames) from an open directory — the actual mechanism behind listing `/tmp`. The second call returns `0` entries, signalling the listing is complete.

## 20. `execve` — 1 call
```
execve("/usr/bin/ls", ["ls", "/tmp"], 0x7ffff10e1ef8 /* 54 vars */) = 0
```
- **Arguments:** executable path, argument vector, environment array (54 vars).
- **Return value:** never returns on success (the process image is replaced); `strace` shows `0` marking the successful start of the new program.
- **Purpose:** Loads and runs a new program in the current process, replacing its memory image. This is how `ls` itself starts executing.

## 21. `arch_prctl` — 1 call
```
arch_prctl(ARCH_SET_FS, 0x7e7296115b00) = 0
```
- **Arguments:** operation (`ARCH_SET_FS`), value (an address).
- **Return value:** `0` on success.
- **Purpose:** Architecture-specific process control (x86-64 only). `ARCH_SET_FS` sets the FS segment base register, which is how thread-local storage (TLS) is implemented on Linux/x86-64.

## 22. `set_tid_address` — 1 call
```
set_tid_address(0x7e7296116128) = 8117
```
- **Arguments:** address of an integer in memory.
- **Return value:** `8117` — the caller's thread ID.
- **Purpose:** Tells the kernel where to clear a flag/wake futex-waiters when this thread exits — used internally by the threading library (glibc) for thread cleanup, even in a single-threaded process like this one.

## 23. `set_robust_list` — 1 call
```
set_robust_list(0x7e7296115de0, 24) = 0
```
- **Arguments:** address of the robust futex list head, its size (`24`).
- **Return value:** `0` on success.
- **Purpose:** Registers a list of mutexes the kernel should mark as "inconsistent" if this thread dies while holding them — protects against deadlocks from crashed threads holding locks.

## 24. `rseq` — 1 call
```
rseq(0x7e7296115680, 0x21, 0, 0x53053053) = 0
```
- **Arguments:** address of a per-thread rseq structure, its size (`0x21`), flags (`0`), a signature value.
- **Return value:** `0` on success.
- **Purpose:** Registers a "restartable sequences" memory area, letting user-space code (in glibc) perform certain fast per-CPU operations that the kernel will safely restart if interrupted — a performance optimization, not required for correctness here.

## 25. `getrandom` — 1 call
```
getrandom("\x04\xeb\x63\xa3\x95\x8b\x4d\xd3", 8, GRND_NONBLOCK) = 8
```
- **Arguments:** buffer, byte count (`8`), flags (`GRND_NONBLOCK`).
- **Return value:** `8` — bytes of randomness written.
- **Purpose:** Fills a buffer with cryptographically secure random bytes from the kernel. Used here by glibc to seed stack-protector / ASLR-related randomization for the process.

## 26. `poll` — 1 call
```
poll([{fd=0, events=0}, {fd=1, events=0}, {fd=2, events=0}], 3, 0) = 0 (Timeout)
```
- **Arguments:** array of `{fd, events}` to watch (stdin, stdout, stderr), count (`3`), timeout in ms (`0` = don't block).
- **Return value:** `0` — no fds had events ready before the timeout.
- **Purpose:** Checks the status of multiple file descriptors at once. Here `ls` is just probing whether stdin/stdout/stderr are already open/valid, not actually waiting for I/O.

## 27. `sched_getaffinity` — 1 call
```
sched_getaffinity(8117, 32, [0 1 2 3]) = 8
```
- **Arguments:** PID (`8117` = self), buffer size (`32`), buffer for the CPU mask.
- **Return value:** `8` (bytes in the mask); buffer shows CPUs 0–3 available.
- **Purpose:** Queries which CPUs the process is allowed to run on — used by glibc to decide things like default thread/parallelism counts.

## 28. `gettid` — 1 call
```
gettid() = 8117
```
- **Arguments:** none.
- **Return value:** `8117` — the calling thread's ID.
- **Purpose:** Returns the kernel thread ID of the caller (distinct from the process ID in multi-threaded programs, though equal here since `ls` is single-threaded).

## 29. `prctl` — 1 call
```
prctl(PR_GET_AUXV, 0x7fffcd800e50, 0x200, 0, 0) = 448
```
- **Arguments:** operation (`PR_GET_AUXV`), buffer, buffer size (`0x200`), unused.
- **Return value:** `448` — bytes of auxiliary vector copied into the buffer.
- **Purpose:** A general-purpose "process control" call for many unrelated operations (here, retrieving the auxiliary vector — extra info the kernel passes a new process at `execve` time, like page size or hardware capability flags).

## 30. `newfstatat` — 1 call
```
newfstatat(AT_FDCWD, "/tmp", {st_mode=S_IFDIR|S_ISVTX|0777, st_size=420, ...}, 0) = 0
```
- **Arguments:** directory fd context (`AT_FDCWD`), path (`/tmp`), buffer for metadata, flags (`0`).
- **Return value:** `0`; buffer filled with `/tmp`'s metadata (a directory, sticky bit set, mode 777).
- **Purpose:** The modern implementation underlying `stat`/`lstat`/`fstat` — gets file metadata for a path, optionally relative to a directory fd.

## 31. `write` — 1 call
```
write(1, "app_trace.txt\nsnap-private-tmp\ns"..., 728) = 728
```
- **Arguments:** file descriptor (`1` = stdout), buffer, byte count (`728`).
- **Return value:** `728` — bytes actually written.
- **Purpose:** Sends output to a file descriptor. This is the one call that actually prints the directory listing to the terminal — everything before it is setup work.

## 32. `exit_group` — 1 call
```
exit_group(0) = ?
```
- **Arguments:** exit status (`0` = success).
- **Return value:** never returns (`?`) — the process (and all its threads) terminates.
- **Purpose:** Terminates the entire process (all threads), not just the calling thread, and reports the exit status to the parent. This is the last thing `ls` does.

---

## Summary: Kernel Call vs. Library Call

Every entry above is a genuine **system call** — a request that crosses from user mode into
kernel mode via a trap/interrupt, because only the kernel can touch hardware, files, memory
mappings, and other processes directly. `strace` works by intercepting exactly this transition
(via `ptrace`), so it only ever sees system calls, never ordinary C library function calls.

Functions like `malloc()`, `printf()`, or `strlen()` are **library calls** — they run entirely
in user mode, in the process's own address space, and don't need the kernel for most of their
work. That's why they don't appear in the trace by name. However, some library functions are
thin wrappers *around* a system call (e.g. `malloc()` calling `brk`/`mmap` when it needs more
heap, or `printf()` calling `write()` once it has formatted the string into a buffer) — in
those cases you see the underlying syscall, not the library function name, because `strace`
traces the kernel boundary, not the C library's internal call stack.
