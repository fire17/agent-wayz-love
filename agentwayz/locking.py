"""Whole lock-file exclusion. Windows releases the byte range on handle close."""
import os

if os.name != "nt":
    from fcntl import flock, LOCK_EX, LOCK_NB
else:
    import errno
    import msvcrt
    import time
    LOCK_EX, LOCK_NB = 2, 4

    def flock(file, mode):
        fd = file if isinstance(file, int) else file.fileno()
        if mode not in (LOCK_EX, LOCK_EX | LOCK_NB):
            raise ValueError("unsupported lock")
        start = time.monotonic()
        pos = os.lseek(fd, 0, os.SEEK_CUR)
        try:
            os.lseek(fd, 0, os.SEEK_SET)
            while True:
                try:
                    msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
                    return
                except OSError as exc:
                    if exc.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                        raise
                    if mode & LOCK_NB or time.monotonic() - start > 30:
                        raise BlockingIOError("map busy") from exc
                    time.sleep(.03)
        finally:
            os.lseek(fd, pos, os.SEEK_SET)
