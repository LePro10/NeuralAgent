// The part of the network guard for programs that are not Node (Rust tests, the daemon, git, a shell):
// guard.mjs loads it into every process on Linux (LD_PRELOAD). Only this computer can be reached;
// anything else fails at once and is written down, also when the program hides the error.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <unistd.h>

#define REAL(name) ((__typeof__(&name))dlsym(RTLD_NEXT, #name))

static void note(const char *what, const char *where, int port) {
  int before = errno;
  char thread[17] = "", line[400]; // a Rust test's thread has the name of the test
  prctl(PR_GET_NAME, thread);
  const char *file = getenv("NA_NET_LOG");
  int n = snprintf(line, sizeof line, port < 0 ? "%s %s" : "%s %s:%d", what, where, port);
  if (n > 0 && n < (int)sizeof line) n += snprintf(line + n, sizeof line - n, " (%s, %s)\n", program_invocation_short_name, thread);
  if (n >= (int)sizeof line) n = sizeof line - 1;
  int fd = file ? open(file, O_WRONLY | O_APPEND | O_CLOEXEC) : -1;
  if (write(fd < 0 ? 2 : fd, line, n) < 0) {}
  if (fd >= 0) close(fd);
  errno = before;
}

// 1: an address of another computer (written down).
static int outside(const char *what, const struct sockaddr *a) {
  char s[INET6_ADDRSTRLEN] = "";
  if (!a) return 0;
  if (a->sa_family == AF_INET) {
    const struct sockaddr_in *v4 = (const void *)a;
    uint32_t ip = ntohl(v4->sin_addr.s_addr);
    if (ip >> 24 == 127 || ip == 0) return 0;
    inet_ntop(AF_INET, &v4->sin_addr, s, sizeof s);
    note(what, s, ntohs(v4->sin_port));
    return 1;
  }
  if (a->sa_family == AF_INET6) {
    const struct sockaddr_in6 *v6 = (const void *)a;
    const struct in6_addr *ip = &v6->sin6_addr;
    if (IN6_IS_ADDR_LOOPBACK(ip) || IN6_IS_ADDR_UNSPECIFIED(ip) || (IN6_IS_ADDR_V4MAPPED(ip) && ip->s6_addr[12] == 127)) return 0;
    inet_ntop(AF_INET6, ip, s, sizeof s);
    note(what, s, ntohs(v6->sin6_port));
    return 1;
  }
  return 0;
}

// Chrome asks the kernel whether there is a way out over IPv6: it connects a datagram socket to this one
// address, which sends nothing, and never writes to it. Refused like the rest (so nothing can follow), but
// not a try to leave. A packet to it, another port, address or kind of socket still is one.
static int route_question(int fd, const struct sockaddr *a) {
  const struct sockaddr_in6 *v6 = (const void *)a;
  struct in6_addr chrome;
  int type = 0;
  socklen_t l = sizeof type;
  return a && a->sa_family == AF_INET6 && v6->sin6_port == htons(443) && inet_pton(AF_INET6, "2001:4860:4860::8888", &chrome) == 1 &&
         IN6_ARE_ADDR_EQUAL(&v6->sin6_addr, &chrome) && !getsockopt(fd, SOL_SOCKET, SO_TYPE, &type, &l) && type == SOCK_DGRAM;
}

int connect(int fd, const struct sockaddr *a, socklen_t n) {
  if (route_question(fd, a)) return errno = ENETUNREACH, -1;
  if (outside("connection to", a)) return errno = ENETUNREACH, -1;
  return REAL(connect)(fd, a, n);
}
ssize_t sendto(int fd, const void *b, size_t n, int f, const struct sockaddr *a, socklen_t l) {
  if (outside("packet to", a)) return errno = ENETUNREACH, -1;
  return REAL(sendto)(fd, b, n, f, a, l);
}
ssize_t sendmsg(int fd, const struct msghdr *m, int f) {
  if (m && outside("packet to", m->msg_name)) return errno = ENETUNREACH, -1;
  return REAL(sendmsg)(fd, m, f);
}
int sendmmsg(int fd, struct mmsghdr *m, unsigned n, int f) {
  for (unsigned i = 0; i < n; i++)
    if (outside("packet to", m[i].msg_hdr.msg_name)) return errno = ENETUNREACH, -1;
  return REAL(sendmmsg)(fd, m, n, f);
}
int getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **res) {
  char ip[16], own[256] = "";
  size_t n = name ? strlen(name) : 0;
  gethostname(own, sizeof own - 1);
  if (n && inet_pton(AF_INET, name, ip) != 1 && !strchr(name, ':') && strcasecmp(name, "localhost") && strcasecmp(name, own) &&
      !(n > 10 && !strcasecmp(name + n - 10, ".localhost"))) {
    note("name", name, -1);
    return EAI_NONAME;
  }
  return REAL(getaddrinfo)(name, service, hints, res);
}
