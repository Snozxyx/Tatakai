"""Send the selected local image to the XDG Wallpaper portal using its file-descriptor API."""

import ctypes
import os
import sys
import time
import uuid

gio = ctypes.CDLL("libgio-2.0.so.0")
glib = ctypes.CDLL("libglib-2.0.so.0")
ptr, string, integer = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int
pointer = ctypes.POINTER(ptr)
callback_type = ctypes.CFUNCTYPE(None, ptr, string, string, string, string, ptr, ptr)


def bind(library, name, result, *arguments):
    function = getattr(library, name)
    function.restype = result
    function.argtypes = arguments
    return function


get_bus = bind(gio, "g_bus_get_sync", ptr, integer, ptr, pointer)
unique_name = bind(gio, "g_dbus_connection_get_unique_name", string, ptr)
new_files = bind(gio, "g_unix_fd_list_new", ptr)
append_file = bind(gio, "g_unix_fd_list_append", integer, ptr, integer, pointer)
subscribe = bind(gio, "g_dbus_connection_signal_subscribe", ctypes.c_uint, ptr, string, string, string, string, string, integer, callback_type, ptr, ptr)
call = bind(gio, "g_dbus_connection_call_with_unix_fd_list_sync", ptr,
            ptr, string, string, string, string, ptr, ptr, integer, integer, ptr, pointer, ptr, pointer)
parse = bind(glib, "g_variant_parse", ptr, ptr, string, ptr, ptr, pointer)
child = bind(glib, "g_variant_get_child_value", ptr, ptr, ctypes.c_size_t)
value_uint = bind(glib, "g_variant_get_uint32", ctypes.c_uint32, ptr)
iterate = bind(glib, "g_main_context_iteration", integer, ptr, integer)

bus = get_bus(2, None, None)
if not bus:
    sys.exit(1)
files = new_files()
fd = os.open(sys.argv[1], os.O_RDONLY)
try:
    handle = append_file(files, fd, None)
finally:
    os.close(fd)
if handle < 0:
    sys.exit(1)

destination = b"org.freedesktop.portal.Desktop"
desktop_path = b"/org/freedesktop/portal/desktop"
token = "tatakai_" + uuid.uuid4().hex
sender = unique_name(bus).decode().lstrip(":").replace(".", "_")
request_path = desktop_path + f"/request/{sender}/{token}".encode()
status = None


@callback_type
def response(_connection, _sender, _path, _interface, _signal, parameters, _unused):
    global status
    status = value_uint(child(parameters, 0))


subscribe(bus, destination, b"org.freedesktop.portal.Request", b"Response", request_path, None, 0,
          response, None, None)
arguments = parse(None, f"('', handle {handle}, {{'handle_token': <'{token}'>, 'show-preview': <true>, 'set-on': <'background'>}})".encode(), None, None, None)
if not arguments or not call(bus, destination, desktop_path, b"org.freedesktop.portal.Wallpaper",
                            b"SetWallpaperFile", arguments, None, 0, 10000, files, None, None, None):
    sys.exit(1)

deadline = time.monotonic() + 90
while status is None and time.monotonic() < deadline:
    iterate(None, False)
    time.sleep(0.05)
sys.exit(0 if status == 0 else 2 if status == 1 else 1)
